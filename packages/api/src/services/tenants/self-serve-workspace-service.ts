import { IDatabaseManager } from '@fromcode119/database';
import { CoercionUtils, SystemConstants, StringUtils, TenantRegistryService, TenantResolverService, WorkspaceSale, CustomerConsole } from '@fromcode119/core';
import { PluginManager } from '@fromcode119/core';
import { TenantAdminService } from '@api/services/tenants/tenant-admin-service';
import { TenantSiteSettings } from '@api/services/tenants/tenant-site-settings';
import { TenantSignupWorkspace } from '@api/services/tenants/tenant-signup-workspace';

/**
 * Creates what a person gets by signing up on a site that offers it ({@link TenantSignupWorkspace}) — a
 * workspace, or a site with a theme when the preset sells one — and makes them its administrator.
 *
 * It goes through `TenantAdminService.create` — the same path, validation, seeding and audit record as an
 * operator creating one by hand — so a self-served tenant is not a second kind of tenant.
 */
export class SelfServeWorkspaceService {
  /** Labels a workspace may never take, because a host by that name means something else. */
  private static readonly RESERVED = new Set(['www', 'api', 'admin', 'console', 'app', 'mail', 'smtp', 'status', 'static', 'cdn', 'auth', 'login', 'help', 'docs', 'blog']);
  private static readonly MAX_LABEL = 40;

  private readonly db: IDatabaseManager;
  private readonly registry: TenantRegistryService;

  constructor(private readonly tenants: TenantAdminService, manager: PluginManager) {
    this.db = ((manager as any).schemaDb ?? manager.db) as IDatabaseManager;
    this.registry = new TenantRegistryService(this.db, TenantResolverService.shared(manager.db));
  }

  /** What sign-up on this site offers: a workspace, or nothing. */
  async offerFor(siteId: string): Promise<TenantSignupWorkspace> {
    if (!siteId) return TenantSignupWorkspace.none();
    return TenantSignupWorkspace.read(this.db, siteId);
  }

  /**
   * Creates the workspace for a verified sign-up and returns the host it is opened on, or `null` when the site no longer
   * offers one (the operator turned it off between sign-up and verification). The full address is the
   * caller's to build: only the request knows the scheme and port the person reached the platform on.
   */
  async provision(input: { siteId: string; name: string; email: string; userId: string }): Promise<{ slug: string; host: string; siteHost: string; siteHeld: boolean; readyAt: string } | null> {
    const offer = await this.offerFor(input.siteId);
    if (!offer.enabled) return null;
    const preset = this.tenants.preset(offer.preset);
    if (!preset) throw new Error(`The sign-up preset "${offer.preset}" is not installed on this platform.`);
    const slug = await this.freeSlug(offer, input.name, input.email);
    // A sold site is a public website, so it always has its address; it is refused here as well as when the offer is saved, because the offer may predate the preset.
    if (preset.kind.isSite && !offer.domain) throw new Error(`The "${preset.id}" preset sells sites, so the sign-up offer needs a domain.`);
    // No domain: the workspace has no address of its own and is opened in the site's console for its customers.
    const host = offer.domain ? `${slug}.${offer.domain}` : '';
    // Where the person opens it: the site's one console for its customers when it has one. Known before
    // anything is created, so a workspace that could be opened nowhere is never made.
    const seller = await this.registry.get(input.siteId);
    const opensAt = (await CustomerConsole.hostOf(this.registry, seller)) || host;
    if (!opensAt) throw new Error('This site gives sign-up workspaces no address and has no console for its customers to open them in.');
    const siteHeld = offer.held && preset.kind.isSite;
    const readyAt = siteHeld ? offer.readyAt : '';
    await this.tenants.create(
      { slug, primaryHost: host, kind: preset.kind.value, preset: offer.preset, adminEmail: input.email, ...(preset.kind.isSite ? { theme: preset.theme } : {}) },
      { id: input.userId, email: input.email, source: 'self-serve-signup', site: input.siteId },
      input.userId,
      async (tenantId) => {
        // Who sold it and to whom: what lets the selling site set this tenant's plan later and its console open it. The owner is the
        // account the membership went to — the person's console account when the address has one. Written before the theme seeds
        // the site, together with the name the person gave and the seller's country and languages, so the seed builds THIS site.
        await new WorkspaceSale(input.siteId, await this.ownerOf(tenantId, input.userId), input.userId, siteHeld).write(this.db, tenantId);
        if (!preset.kind.isSite) return;
        const settings = new TenantSiteSettings(this.db);
        await settings.inheritLocale(tenantId, input.siteId);
        if (input.name.trim()) await settings.write(tenantId, SystemConstants.META_KEY.SITE_NAME, input.name.trim());
        if (siteHeld) await settings.write(tenantId, SystemConstants.META_KEY.HOLDING_READY_AT, readyAt);
      },
    );
    return { slug, host: opensAt, siteHost: preset.kind.isSite ? host : '', siteHeld, readyAt };
  }

  /**
   * The address a sign-up under `name` gets if it is created now, or empty when the offer gives none. It is
   * not held for anyone: somebody else confirming the same name first takes it.
   */
  async addressFor(siteId: string, name: string, email: string): Promise<string> {
    const offer = await this.offerFor(siteId);
    return offer.enabled && offer.domain ? `${await this.freeSlug(offer, name, email)}.${offer.domain}` : '';
  }

  private async freeSlug(offer: TenantSignupWorkspace, name: string, email: string): Promise<string> {
    return SelfServeWorkspaceService.freeLabel(SelfServeWorkspaceService.baseLabel(name, email), offer.domain, await this.takenNames());
  }

  /** The account the new workspace's membership went to — read from the membership itself, never guessed. */
  private async ownerOf(workspaceId: string, buyerId: string): Promise<string> {
    const rows = await this.db.withPlatformAdmin(() => this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { tenant_id: workspaceId } }));
    // A raw read: the platform's own rows come back with their column names, as `TenantMembership.from` reads them.
    const members = (Array.isArray(rows) ? rows : []).map((row: any) => CoercionUtils.toString(row?.user_id)).filter(Boolean);
    return members.includes(buyerId) || members.length !== 1 ? buyerId : members[0];
  }

  /**
   * A workspace's address as the person will open it: the scheme and port of the request they made (a
   * platform behind TLS on 443 gives `https://host/`, a local one on its own port keeps that port).
   */
  static address(host: string, request: { host: string; proto: string }): string {
    const port = /:(\d+)$/.exec(request.host)?.[1] ?? '';
    const standard = (request.proto === 'https' && port === '443') || (request.proto === 'http' && port === '80');
    return `${request.proto}://${host}${port && !standard ? `:${port}` : ''}/`;
  }

  /** The label the person's own words give, else their email's, else a neutral one. */
  static baseLabel(name: string, email: string): string {
    const fromName = StringUtils.slugify(name, '');
    const fromEmail = StringUtils.slugify(CoercionUtils.toString(email).split('@')[0], '');
    const label = (fromName || fromEmail || 'workspace').replace(/_/g, '-').slice(0, SelfServeWorkspaceService.MAX_LABEL).replace(/-+$/g, '');
    return label || 'workspace';
  }

  /** The first of `label`, `label-2`, `label-3`… that no tenant uses as a slug or, under a domain, as a host. */
  static freeLabel(label: string, domain: string, taken: { slugs: Set<string>; hosts: Set<string> }): string {
    for (let n = 1; n < 10_000; n++) {
      const candidate = n === 1 ? label : `${label}-${n}`;
      if (SelfServeWorkspaceService.RESERVED.has(candidate)) continue;
      if (taken.slugs.has(candidate) || (domain && taken.hosts.has(`${candidate}.${domain}`))) continue;
      return candidate;
    }
    throw new Error('No free workspace address was found for this name.');
  }

  private async takenNames(): Promise<{ slugs: Set<string>; hosts: Set<string> }> {
    const tenants = await this.registry.list();
    return {
      slugs: new Set(tenants.map((tenant) => tenant.slug)),
      hosts: new Set(tenants.flatMap((tenant) => tenant.hosts())),
    };
  }
}
