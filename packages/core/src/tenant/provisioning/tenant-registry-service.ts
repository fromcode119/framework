import { CoercionUtils } from '@core/utils/coercion-utils';
import { ApplicationUrlUtils } from '@core/utils/application-url-utils';
import { SystemConstants } from '@core/constants/system.constants';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
import { TenantThemeAccess } from '@core/theme/tenant-theme-access';
import { TenantHostRole } from '@core/tenant/tenant-host-role';
import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { SitePublicAddress } from '@core/tenant/site-public-address';
import { TenantIdentity } from '@core/tenant/provisioning/tenant-identity';
import { ServedAddressSettings } from '@core/tenant/provisioning/served-address-settings';

/**
 * The writer of `_system_tenants` — the one `TenantResolverService` never had.
 *
 * Every write here ends in `invalidate()` on the LIVE resolver (the instance the request middleware
 * routes with), plus the per-tenant plugin and theme caches. That is what makes "no restart" true
 * for tenant changes: a second resolver with its own cache would have routed one customer's traffic
 * by yesterday's hosts until someone restarted the api.
 *
 * Uniqueness of hosts is checked ACROSS primary hosts and aliases of every tenant, not only against
 * the UNIQUE constraint on `primary_host`: an alias colliding with another tenant's primary host is
 * exactly the ambiguity the routing table must never contain.
 */
export class TenantRegistryService {
  constructor(private readonly db: any, private readonly resolver: TenantResolverService) {}

  async list(): Promise<TenantRecord[]> {
    const rows: Array<Record<string, unknown>> = await this.db.find(SystemConstants.TABLE.TENANTS, { orderBy: { slug: 'asc' } });
    return (rows ?? []).map((row) => TenantRecord.from(row));
  }

  async get(id: string): Promise<TenantRecord | null> {
    const row = await this.db.findOne(SystemConstants.TABLE.TENANTS, { id: CoercionUtils.toString(id) });
    return row ? TenantRecord.from(row) : null;
  }

  async count(): Promise<number> {
    return (await this.list()).length;
  }

  /** Refuses ids, slugs and hosts already taken. `exceptId` lets an update keep its own values. */
  async assertAvailable(identity: TenantIdentity, exceptId: string | null = null): Promise<void> {
    const others = (await this.list()).filter((tenant) => tenant.id !== exceptId);
    if (others.some((tenant) => tenant.id === identity.id)) throw new Error(`A tenant with id "${identity.id}" already exists.`);
    if (others.some((tenant) => tenant.slug === identity.slug)) throw new Error(`A tenant with slug "${identity.slug}" already exists.`);
    const taken = new Map<string, string>();
    for (const tenant of others) for (const host of tenant.hosts()) taken.set(host, tenant.slug);
    for (const host of identity.hosts) {
      const owner = taken.get(host);
      if (owner) throw new Error(`Host "${host}" already routes to tenant "${owner}".`);
    }
    const current = exceptId ? await this.get(exceptId) : null;
    const circleId = current?.circleId ?? '';
    TenantRegistryService.assertPublicAddress(identity, others, circleId);
    TenantRegistryService.assertStillShown(identity, others, current);
    const covered = others.find((tenant) => tenant.publicAddress?.covers(identity.consolePath) && identity.hosts.includes(tenant.publicAddress.host));
    if (covered) throw new Error(`Console path "${identity.consolePath}" is where the site "${covered.slug}" is shown; choose another path.`);
  }

  /**
   * A public address is a free path on a host ANOTHER site is shown on: anywhere else it would never be
   * reached. The two share one origin in the browser, where neither can be kept from reading the other, so
   * only sites of one circle may.
   */
  private static assertPublicAddress(identity: TenantIdentity, others: readonly TenantRecord[], circleId: string): void {
    const address = SitePublicAddress.read(identity.publicAddress);
    if (!address) return;
    const parent = others.find((tenant) => tenant.storefrontHosts().includes(address.host));
    if (!parent || parent.publicAddress) throw new Error(`Public address "${address}" needs another site that is shown on ${address.host}.`);
    if (!circleId || parent.circleId !== circleId) throw new Error(`Public address "${address}" is on the domain of "${parent.slug}": put both sites in one circle first.`);
    if (address.covers(parent.consolePath) || address.covers(TenantRegistryService.platformConsoleOn(address.host))) throw new Error(`Public address "${address}" is where a console opens on ${address.host}; choose another path.`);
    const taken = others.find((tenant) => tenant.publicAddress?.toString() === address.toString());
    if (taken) throw new Error(`Public address "${address}" already belongs to "${taken.slug}".`);
  }

  /** A host other sites are shown under stays a storefront of their circle: it is neither dropped nor taken over by a stranger. */
  private static assertStillShown(identity: TenantIdentity, others: readonly TenantRecord[], current: TenantRecord | null): void {
    const mine = new Set([...(current?.storefrontHosts() ?? []), ...identity.hosts]);
    for (const site of others) {
      const host = site.publicAddress?.host ?? '';
      if (!mine.has(host)) continue;
      const role = TenantHostRole.find(identity.hostRoles[host]);
      const storefront = identity.hosts.includes(host) && (!role || role === TenantHostRole.STOREFRONT);
      if (!storefront || !current?.circleId || current.circleId !== site.circleId) throw new Error(`"${site.slug}" is shown at ${site.publicAddress}: clear its public address first.`);
    }
  }

  /** The path the platform's own console opens at on this host, '' when it is on another host. */
  private static platformConsoleOn(host: string): string {
    try {
      const url = new URL(ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.ADMIN_APP));
      return url.hostname.toLowerCase() === host ? url.pathname.replace(/\/+$/, '') : '';
    } catch { return ''; }
  }

  async create(identity: TenantIdentity): Promise<TenantRecord> {
    await this.assertAvailable(identity);
    await this.db.insert(SystemConstants.TABLE.TENANTS, {
      id: identity.id,
      slug: identity.slug,
      // NULL for a tenant with no host of its own: the column is UNIQUE, and NULLs never collide.
      primary_host: identity.primaryHost || null,
      host_aliases: JSON.stringify(identity.hostAliases),
      host_roles: JSON.stringify(identity.hostRoles),
      host_plugins: Object.keys(identity.hostPlugins).length ? JSON.stringify(identity.hostPlugins) : null,
      state: identity.state,
      kind: identity.kind.value,
      visibility: String(identity.visibility.value),
      environment: String(identity.environment.value),
      appearance: identity.appearance,
      console_path: identity.consolePath || null,
      public_address: identity.publicAddress || null,
      created_at: new Date(),
      updated_at: new Date(),
    });
    this.invalidate(identity.id);
    const created = await this.get(identity.id);
    if (!created) throw new Error(`Tenant "${identity.id}" was not found after insert.`);
    return created;
  }

  /**
   * The identity a tenant would have after this patch, validated, without writing anything: what
   * `update` writes, and what a caller checks a rule against before any of its own writes.
   */
  static identityAfter(current: TenantRecord, patch: { slug?: unknown; primaryHost?: unknown; hostAliases?: unknown; state?: unknown; visibility?: unknown; environment?: unknown; appearance?: unknown; hostRoles?: unknown; hostPlugins?: unknown; consolePath?: unknown; publicAddress?: unknown }): TenantIdentity {
    return TenantIdentity.from({
      id: current.id,
      slug: patch.slug ?? current.slug,
      primaryHost: patch.primaryHost ?? current.primaryHost,
      hostAliases: patch.hostAliases ?? current.hostAliases,
      state: patch.state ?? current.state,
      kind: current.kind,
      // Unstated means UNCHANGED on an update — the create-time default must not re-close a site
      // every time somebody edits its host.
      visibility: patch.visibility ?? current.visibility.value,
      // Unstated means UNCHANGED here too — editing a host must not quietly re-arm a sandbox.
      environment: patch.environment ?? current.environment.value,
      appearance: patch.appearance ?? current.appearance,
      // Unstated means UNCHANGED, like visibility and environment above.
      hostRoles: patch.hostRoles ?? current.hostRoles,
      // Unstated means UNCHANGED; an explicit `{}` unbinds every host.
      hostPlugins: patch.hostPlugins ?? current.hostPlugins,
      // Unstated means UNCHANGED; an explicit '' clears it.
      consolePath: patch.consolePath ?? current.consolePath,
      // Unstated means UNCHANGED; an explicit '' puts the site back on its own host.
      publicAddress: patch.publicAddress ?? current.publicAddress?.toString(),
    });
  }

  /** The kind never changes after creation (it decides routing and login); the appearance of a workspace may. */
  async update(id: string, patch: { slug?: unknown; primaryHost?: unknown; hostAliases?: unknown; state?: unknown; visibility?: unknown; environment?: unknown; appearance?: unknown; hostRoles?: unknown; hostPlugins?: unknown; consolePath?: unknown; publicAddress?: unknown }): Promise<TenantRecord> {
    const current = await this.get(id);
    if (!current) throw new Error(`Tenant "${id}" does not exist.`);
    const identity = TenantRegistryService.identityAfter(current, patch);
    await this.assertAvailable(identity, current.id);
    // Before the write: if clearing fails nothing is half done, and the save can simply be repeated.
    await this.forgetHosts(current, identity.hosts);
    await this.db.update(SystemConstants.TABLE.TENANTS, { id: current.id }, {
      slug: identity.slug,
      // NULL for a tenant with no host of its own: the column is UNIQUE, and NULLs never collide.
      primary_host: identity.primaryHost || null,
      host_aliases: JSON.stringify(identity.hostAliases),
      // Written, like every other resolved field — see the note below about `visibility`, which was
      // carried this far and dropped, leaving its control dead for months.
      host_roles: JSON.stringify(identity.hostRoles),
      host_plugins: Object.keys(identity.hostPlugins).length ? JSON.stringify(identity.hostPlugins) : null,
      state: identity.state,
      // Resolved above and then NEVER WRITTEN. The Sites form's "Visible to" dropdown sent a value on
      // every save, the identity carried it here, and this statement dropped it on the floor — so a
      // site could be created private and could never be opened or closed again from the admin. The
      // one control that decides who may read a site did nothing at all.
      visibility: String(identity.visibility.value),
      // Written, not merely resolved — see the note above about `visibility`, which was carried this
      // far and then dropped, leaving its control dead for months.
      environment: String(identity.environment.value),
      appearance: identity.appearance,
      console_path: identity.consolePath || null,
      public_address: identity.publicAddress || null,
      updated_at: new Date(),
    });
    this.invalidate(current.id);
    const updated = await this.get(current.id);
    if (!updated) throw new Error(`Tenant "${current.id}" was not found after update.`);
    return updated;
  }

  /** Puts a site in a circle, or on its own when `circleId` is empty. `SiteCircleService` is the caller. */
  async setCircle(id: string, circleId: string): Promise<void> {
    await this.db.update(SystemConstants.TABLE.TENANTS, { id }, { circle_id: circleId || null, updated_at: new Date() });
    this.invalidate(id);
  }

  /** Removes the registry row and the tenant's configuration rows. Tenant DATA is `TenantEraser`'s job, and runs first. */
  async remove(id: string): Promise<void> {
    const tenantId = CoercionUtils.toString(id);
    if (!tenantId) return;
    const current = await this.get(tenantId);
    const hosts = current?.storefrontHosts() ?? [];
    const shown = (await this.list()).find((site) => site.id !== tenantId && site.publicAddress && hosts.includes(site.publicAddress.host));
    if (shown) throw new Error(`"${shown.slug}" is shown at ${shown.publicAddress}: clear its public address first.`);
    if (current) await this.forgetHosts(current, null);
    await this.db.delete(SystemConstants.TABLE.TENANT_PLUGINS, { tenant_id: tenantId });
    await this.db.delete(SystemConstants.TABLE.TENANT_THEMES, { tenant_id: tenantId });
    await this.db.delete(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { tenant_id: tenantId });
    await this.db.delete(SystemConstants.TABLE.CIRCLE_ADMIN_GRANTS, { site_id: tenantId });
    await this.db.delete(SystemConstants.TABLE.TENANTS, { id: tenantId });
    this.invalidate(tenantId);
  }

  /** Clears the settings that still name hosts this site is losing. `next` is null when the site itself goes. */
  private async forgetHosts(current: TenantRecord, next: readonly string[] | null): Promise<void> {
    const kept = next ?? [];
    const gone = current.hosts().filter((host) => !kept.includes(host));
    if (!gone.length) return;
    const others = (await this.list()).filter((site) => site.id !== current.id);
    // The last site going (a first adoption rolled back) leaves an installation without sites, whose own addresses these are.
    if (!next && !others.length) return;
    await new ServedAddressSettings(this.db).forget(gone, next ? current.id : null, kept, [...kept, ...others.flatMap((site) => site.hosts())]);
  }

  /** After a site's id changed underneath the registry (`TenantIdRenamer`): forget both. */
  forgetRenamed(oldId: string, newId: string): void {
    this.invalidate(oldId);
    this.invalidate(newId);
  }

  private invalidate(tenantId: string): void {
    this.resolver.invalidate();
    PluginTenantAccess.invalidate(tenantId);
    TenantThemeAccess.invalidate(tenantId);
  }
}
