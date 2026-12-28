import { ProcessSignals } from '@core/signals/process-signals';
import { ProcessSignal } from '@core/signals/enums/process-signal.enum';
import { SystemConstants } from '@core/constants/system.constants';
import { TenantRecord } from '@core/tenant/tenant-record';
import { SitePublicAddress } from '@core/tenant/site-public-address';

/**
 * Host → tenant.
 *
 * Framework-owned: `_system_tenants` is a system table and no plugin reads it. It is also the one
 * table that is never tenant-scoped, because it is what RESOLVES tenancy — it has to be readable
 * before a tenant is known.
 *
 * The map is cached because it is consulted on every request, and it is invalidated EXPLICITLY on
 * tenant writes rather than expiring on a timer. A silently stale map would route one customer's
 * traffic into another customer's tenant, so staleness has to be impossible, not merely brief.
 */
export class TenantResolverService {
  private static instance: TenantResolverService | null = null;

  private cache: { byHost: Map<string, TenantRecord>; byId: Map<string, TenantRecord> } | null = null;

  constructor(private readonly db: any) {}

  /**
   * THE process's resolver. The request middleware routes with it and the tenant registry
   * invalidates it — one instance by construction, because a second one with its own cache would
   * keep routing by yesterday's hosts after a tenant was created or re-pointed, and nothing would say so.
   */
  static shared(db: any): TenantResolverService {
    if (!TenantResolverService.instance) TenantResolverService.instance = new TenantResolverService(db);
    return TenantResolverService.instance;
  }

  /** Test seam. */
  static resetShared(): void {
    TenantResolverService.instance = null;
  }

  /**
   * The tenant owning `host`, or null.
   *
   * Null means REFUSE. It never falls back to a default tenant, and a SUSPENDED tenant is still
   * returned so the caller can distinguish "suspended" from "domain not configured" — two very
   * different things to put in front of an operator.
   */
  async resolveByHost(host: string): Promise<TenantRecord | null> {
    const needle = String(host ?? '').trim().toLowerCase();
    if (!needle) return null;
    return (await this.tenants()).byHost.get(needle) ?? null;
  }

  /** The tenant with this id, or null. Used by the admin surface, which resolves by id not host. */
  async resolveById(tenantId: string): Promise<TenantRecord | null> {
    const needle = String(tenantId ?? '').trim();
    if (!needle) return null;
    return (await this.tenants()).byId.get(needle) ?? null;
  }

  /**
   * Every ACTIVE tenant, once each.
   *
   * The host map is keyed by host and a tenant has several, so this dedupes by id — iterating the
   * map directly would run background work two or three times for the same customer. Suspended
   * tenants are excluded: they are returned by `resolveByHost` so a request can say WHY it was
   * refused, but nothing should be running work on their behalf.
   */
  async listActive(): Promise<TenantRecord[]> {
    return [...(await this.tenants()).byId.values()].filter((tenant) => tenant.isActive);
  }

  /** The site shown at `address`, a path of another site's domain (`example.com/de`). */
  async resolveByAddress(address: string): Promise<TenantRecord | null> {
    const wanted = SitePublicAddress.read(address)?.toString();
    return (wanted && (await this.list()).find((tenant) => tenant.publicAddress?.toString() === wanted)) || null;
  }

  /** Every tenant, once each, suspended ones included: for a rule about how sites stand to each other. */
  async list(): Promise<TenantRecord[]> {
    return [...(await this.tenants()).byId.values()];
  }

  /** Call after any write to `_system_tenants`. Every api process routes by its own copy, so all of them forget it. */
  invalidate(): void {
    this.cache = null;
    ProcessSignals.announce(ProcessSignal.SITES_CHANGED);
  }

  private static readonly forgetting = ProcessSignals.on(ProcessSignal.SITES_CHANGED, () => {
    if (TenantResolverService.instance) TenantResolverService.instance.cache = null;
  });

  /**
   * Every tenant, by host and by id. A workspace with no address of its own is in `byId` only: it is
   * opened through a session bound to it, never by a Host header, and keying tenants by host alone
   * made it unreachable by id as well.
   */
  private async tenants(): Promise<{ byHost: Map<string, TenantRecord>; byId: Map<string, TenantRecord> }> {
    if (this.cache) return this.cache;
    const rows: Array<Record<string, unknown>> = await this.db.find(SystemConstants.TABLE.TENANTS, {});
    const byHost = new Map<string, TenantRecord>();
    const byId = new Map<string, TenantRecord>();
    for (const row of rows ?? []) {
      const tenant = TenantRecord.from(row);
      byId.set(tenant.id, tenant);
      for (const host of tenant.hosts()) {
        byHost.set(host, tenant);
      }
    }
    this.cache = { byHost, byId };
    return this.cache;
  }
}
