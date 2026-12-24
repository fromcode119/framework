import { IDatabaseManager } from '@fromcode119/database';
import { CoercionUtils, SystemConstants } from '@fromcode119/core';
import { PluginManager } from '@fromcode119/core';
import { SelfServeWorkspaceService } from '@api/services/tenants/self-serve-workspace-service';
import { SiteHoldingPage } from '@api/services/tenants/site-holding-page';
import { TenantSignupWorkspace } from '@api/services/tenants/tenant-signup-workspace';
import { IPendingWorkspaceStore } from '@api/services/tenants/interfaces/pending-workspace-store.interface';

/**
 * The workspace a sign-up owes its account, from the moment the form is sent until it exists.
 *
 * Remembered at sign-up and created only once the email is proved, so an address nobody owns gets no
 * workspace. The row is removed only after the workspace exists: a failed creation is logged, released and
 * tried again at the account's next sign-in (`login`), never lost and never shown as a dead end.
 */
export class PendingSignupWorkspace {
  /** How long a claimed row is left to the request creating it before another may take over. */
  static readonly CLAIM_STALE_MS = 10 * 60 * 1000;

  constructor(
    private readonly workspaces: SelfServeWorkspaceService,
    private readonly store: IPendingWorkspaceStore,
    private readonly manager: Pick<PluginManager, 'hooks' | 'writeLog' | 'db' | 'themeManager'>,
  ) {}

  static key(userId: number | string): string {
    return `signup_workspace_pending:${userId}`;
  }

  /** The rows live in the platform's own meta, beside the account's other sign-in state. */
  static metaStore(db: IDatabaseManager): IPendingWorkspaceStore {
    const META = SystemConstants.TABLE.META;
    return {
      get: async (key) => {
        const row: any = await db.withPlatformAdmin(() => db.findOne(META, { key }));
        return row ? CoercionUtils.toString(row.value) : null;
      },
      put: (key, value) => db.withPlatformAdmin(async () => {
        if (await db.findOne(META, { key })) await db.update(META, { key }, { value });
        else await db.insert(META, { key, value });
      }),
      remove: async (key) => { await db.withPlatformAdmin(() => db.delete(META, { key })); },
      swap: async (key, from, to) => Boolean(await db.withPlatformAdmin(() => db.update(META, { key, value: from }, { value: to }))),
    };
  }

  /** What sign-up on this site offers: a workspace, or nothing. */
  offerFor(siteId: string): Promise<TenantSignupWorkspace> {
    return this.workspaces.offerFor(siteId);
  }

  /** The address the workspace will be created at, as long as nobody takes it first; empty when it gets none. */
  addressFor(siteId: string, name: string, email: string): Promise<string> {
    return this.workspaces.addressFor(siteId, name, email);
  }

  /** Owes a new account the workspace this site's sign-up offers, under `name`; nothing without a name or an offer. */
  async oweOnSignUp(userId: number | string, siteId: string, name: string): Promise<void> {
    if (name && (await this.offerFor(siteId)).enabled) await this.remember(userId, siteId, name);
  }

  async remember(userId: number | string, siteId: string, name: string): Promise<void> {
    await this.store.put(PendingSignupWorkspace.key(userId), JSON.stringify({ siteId, name }));
  }

  /**
   * Creates the owed workspace and announces it, and returns where to open it, and the website's own address when a site was
   * sold, whether it is still closed to visitors and the promised day as this site writes days — on the scheme and port of `request`, the one the person made. Null when none is owed, another request has it, or it failed.
   */
  async settle(userId: string, email: string, request: { host: string; proto: string }): Promise<{ slug: string; host: string; url: string; siteUrl: string; siteHeld: boolean; readyAt: string; readyDay: string } | null> {
    try {
      const created = await this.create(userId, email);
      if (!created) return null;
      this.manager.hooks.emit('auth:workspace:created', { userId, email, slug: created.slug, host: created.host });
      await this.manager.writeLog('INFO', `Workspace ${created.slug} created for ${email}`, 'system', { event: 'auth.workspace.created', userId, slug: created.slug, host: created.host }).catch(() => {});
      const { slug, host, siteHost, siteHeld, readyAt } = created;
      return { slug, host, url: SelfServeWorkspaceService.address(host, request), siteUrl: siteHost ? SelfServeWorkspaceService.address(siteHost, request) : '', siteHeld, readyAt, readyDay: await SiteHoldingPage.promisedDay(this.manager.db as IDatabaseManager, this.manager.themeManager, readyAt) };
    } catch (error) {
      await this.manager.writeLog('ERROR', `Workspace for ${email} could not be created: ${(error as Error)?.message}`, 'system', { event: 'auth.workspace.failed', userId }).catch(() => {});
      return null;
    }
  }

  private async create(userId: string, email: string): Promise<{ slug: string; host: string; siteHost: string; siteHeld: boolean; readyAt: string } | null> {
    const key = PendingSignupWorkspace.key(userId);
    const raw = await this.store.get(key);
    if (!raw) return null;
    let pending: Record<string, unknown> = {};
    try { pending = CoercionUtils.toObject(JSON.parse(raw)); } catch { pending = {}; }
    // Claimed before anything is created: a second request for the same sign-up (the link clicked twice, a
    // sign-in racing the confirmation) finds the row changed and creates nothing. A claim older than
    // CLAIM_STALE_MS belongs to a request that died, and may be taken over.
    const claimedAt = Date.parse(CoercionUtils.toString(pending.claimedAt));
    if (!Number.isNaN(claimedAt) && Date.now() - claimedAt < PendingSignupWorkspace.CLAIM_STALE_MS) return null;
    const claim = JSON.stringify({ ...pending, claimedAt: new Date().toISOString() });
    if (!(await this.store.swap(key, raw, claim))) return null;
    let created: { slug: string; host: string; siteHost: string; siteHeld: boolean; readyAt: string } | null;
    try {
      created = await this.workspaces.provision({ siteId: CoercionUtils.toString(pending.siteId), name: CoercionUtils.toString(pending.name), email, userId });
    } catch (error) {
      // Released, so the next sign-in tries again.
      await this.store.swap(key, claim, raw).catch(() => false);
      throw error;
    }
    await this.store.remove(key);
    return created;
  }
}
