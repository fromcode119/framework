import { randomBytes, randomUUID } from 'crypto';
import { CoercionUtils, TenantMode } from '@fromcode119/core';
import { McpTokenStore } from '@api/controllers/mcp/mcp-token-store';
import { McpTokenView } from '@api/controllers/mcp/mcp-token-view';
import { McpTokenClient } from '@api/controllers/mcp/mcp-token-client';
import { IMcpTokenSummary } from '@api/controllers/mcp/interfaces/mcp-token-summary.interface';

/**
 * Issues, lists and revokes MCP API tokens.
 *
 * The RAW key is returned exactly once, at issue time, and never stored — only its SHA-256 hash, used
 * as the row key, which is the same lookup `McpTokenLookupService` performs. `list()` therefore cannot
 * leak a key even by accident, because the service never holds one.
 *
 * Every token records the SITE it is bound to (`tenantId`, or `null` for all sites), and lives in the
 * platform partition so an api-key request can find it before any site is bound. Tokens issued before
 * that lived in their issuing site's partition; they are listed and revoked from that site's session
 * exactly as before, marked `legacy`.
 */
export class McpTokenService {
  constructor(private readonly store: McpTokenStore) {}

  /**
   * `client` marks a key an outside app obtained through the consent page (`OAuthController`) rather
   * than one an admin made by hand: it is listed under Connected apps, and its scopes bind the WHOLE
   * api, not only the tool surface (`ScopedKeyRouteGate`) — the consent page promised that.
   */
  async issue(userId: number, label: string, scopes: string[], expiresAt: string | null, tenantId: string | null, client: McpTokenClient | null = null): Promise<{ rawKey: string; tokenId: string }> {
    const rawKey = randomBytes(32).toString('hex');
    const tokenId = randomUUID();
    const hash = McpTokenStore.hash(rawKey);
    const createdAt = new Date().toISOString();
    const cleanScopes = scopes.map((s) => CoercionUtils.toString(s)).filter(Boolean);
    const cleanLabel = CoercionUtils.toString(label);
    const clientField = client ? { client: client.toJSON() } : {};

    await this.store.writePlatformRow(hash, { userId, tokenId, label: cleanLabel, scopes: cleanScopes, createdAt, expiresAt, tenantId, ...clientField });

    const index = await this.store.readPlatformIndex();
    index.push({ tokenId, label: cleanLabel, scopes: cleanScopes, createdAt, expiresAt, lastUsedAt: null, keyHash: hash, tenantId, userId, ...clientField });
    await this.store.writePlatformIndex(index);

    return { rawKey, tokenId };
  }

  /**
   * Revokes the keys the same app already holds from the same person on the same site, so approving
   * an app again REPLACES its access instead of leaving the old key alive beside the new one.
   */
  async revokeClientKeys(clientRef: string, userId: number, tenantId: string | null): Promise<number> {
    const matches = (await this.store.readPlatformIndex()).filter((entry) => McpTokenClient.from(entry?.client)?.ref === clientRef
      && Number(entry?.userId || 0) === userId && McpTokenService.tenantOf(entry) === tenantId);
    for (const entry of matches) await this.revoke(String(entry.tokenId), new McpTokenView(null, true));
    return matches.length;
  }

  /** The apps THIS person connected on this site — what their own account page lists. Never anyone else's. */
  async connectionsOf(userId: number, tenantId: string | null): Promise<IMcpTokenSummary[]> {
    return (await this.store.readPlatformIndex())
      .filter((entry) => McpTokenService.isConnectionOf(entry, userId, tenantId))
      .map((entry) => McpTokenService.summary(entry, McpTokenService.tenantOf(entry), false));
  }

  /** Disconnects one of the person's own apps; `false` when the key is not theirs, not an app's, or gone. */
  async revokeConnection(tokenId: string, userId: number, tenantId: string | null): Promise<boolean> {
    const entry = (await this.store.readPlatformIndex()).find((e) => String(e.tokenId) === CoercionUtils.toString(tokenId));
    if (!entry || !McpTokenService.isConnectionOf(entry, userId, tenantId)) return false;
    return this.revoke(String(entry.tokenId), new McpTokenView(null, true));
  }

  /**
   * A single-site deployment became its own first site: every token it had meant THAT site, because
   * there was no other. Left without a site they would become all-sites tokens, and every call they
   * make without naming a site would be refused — the machine clients of the shop stop on the restart.
   * So each gets the adopted site, and the copies adoption made of them in the site's partition (the
   * settings are copied there) are dropped, or each token would be listed twice. Returns how many.
   */
  async bindUnboundTo(tenantId: string): Promise<number> {
    const rows = await this.store.readUnownedRows();
    const index = rows.find((row) => row.key === McpTokenStore.INDEX_KEY);
    let bound = 0;
    for (const row of rows) {
      if (row.key === McpTokenStore.INDEX_KEY) continue;
      let payload: Record<string, unknown> | null = null;
      try { payload = JSON.parse(row.value); } catch { payload = null; }
      if (!payload || McpTokenService.tenantOf(payload)) continue;
      await this.store.writeUnownedRow(row.key, JSON.stringify({ ...payload, tenantId }));
      bound += 1;
    }
    if (index) {
      let entries: any[] = [];
      try { const parsed = JSON.parse(index.value); entries = Array.isArray(parsed) ? parsed : []; } catch { entries = []; }
      await this.store.writeUnownedRow(index.key, JSON.stringify(entries.map((entry) => (McpTokenService.tenantOf(entry) ? entry : { ...entry, tenantId }))));
    }
    if (rows.length) await this.store.deleteSiteCopies(tenantId, rows.map((row) => row.key));
    return bound;
  }

  /** The tokens `view` may see: platform-partition tokens it is allowed to, plus its site's legacy tokens. */
  async list(view: McpTokenView): Promise<IMcpTokenSummary[]> {
    const platform = (await this.store.readPlatformIndex())
      .filter((entry) => view.sees(McpTokenService.tenantOf(entry)))
      .map((entry) => McpTokenService.summary(entry, McpTokenService.tenantOf(entry), false));
    if (!TenantMode.isEnabled() || !view.tenantId) return platform;
    const legacy = (await this.store.readScopedIndex()).map((entry) => McpTokenService.summary(entry, view.tenantId, true));
    return [...platform, ...legacy];
  }

  async revoke(tokenId: string, view: McpTokenView): Promise<boolean> {
    const target = CoercionUtils.toString(tokenId);
    if (!target) return false;

    const index = await this.store.readPlatformIndex();
    const entry = index.find((e) => String(e.tokenId) === target);
    if (entry) {
      if (!view.sees(McpTokenService.tenantOf(entry))) return false;
      // The credential row goes first. If the index write then failed, the worst outcome is an
      // orphaned index entry for a key that no longer authenticates — the reverse order could leave
      // a live key that nothing lists.
      await this.store.deletePlatformRow(String(entry.keyHash));
      await this.store.writePlatformIndex(index.filter((e) => String(e.tokenId) !== target));
      return true;
    }

    if (!TenantMode.isEnabled() || !view.tenantId) return false;
    const scoped = await this.store.readScopedIndex();
    const legacy = scoped.find((e) => String(e.tokenId) === target);
    if (!legacy) return false;
    await this.store.deleteScopedRow(String(legacy.keyHash));
    await this.store.writeScopedIndex(scoped.filter((e) => String(e.tokenId) !== target));
    return true;
  }

  private static isConnectionOf(entry: any, userId: number, tenantId: string | null): boolean {
    return Boolean(McpTokenClient.from(entry?.client)) && userId > 0 && Number(entry?.userId || 0) === userId
      && McpTokenService.tenantOf(entry) === tenantId;
  }

  private static tenantOf(entry: any): string | null {
    const tenant = CoercionUtils.toString(entry?.tenantId);
    return tenant || null;
  }

  private static summary(entry: any, site: string | null, legacy: boolean): IMcpTokenSummary {
    return {
      tokenId: String(entry.tokenId || ''),
      label: String(entry.label || ''),
      scopes: Array.isArray(entry.scopes) ? entry.scopes.map((s: any) => String(s)) : [],
      createdAt: String(entry.createdAt || ''),
      expiresAt: entry.expiresAt ? String(entry.expiresAt) : null,
      lastUsedAt: entry.lastUsedAt ? String(entry.lastUsedAt) : null,
      site,
      legacy,
      client: McpTokenClient.from(entry?.client)?.toJSON() ?? null,
      userId: Number(entry?.userId || 0) || null,
    };
  }
}
