import { TenantRecord } from '@core/tenant/tenant-record';

/**
 * The one console a site's customers work in, and whose customers it serves.
 *
 * It is the site's own (a host with the customers' console role). A site that has none uses the one its
 * circle has: the sites of a circle already share their accounts, so one address can serve the customers of
 * all of them. With several in the circle none is taken, because nothing says which.
 */
export class CustomerConsole {
  /** The host the customers of `site` work on, or ''. */
  static hostIn(site: TenantRecord | null | undefined, sites: readonly TenantRecord[]): string {
    if (!site || site.isWorkspace) return '';
    const own = site.customerConsoleHosts()[0];
    if (own || !site.circleId) return own ?? '';
    const shared = sites.filter((other) => other.circleId === site.circleId && !other.isWorkspace && other.customerConsoleHosts().length > 0);
    return shared.length === 1 ? shared[0].customerConsoleHosts()[0] : '';
  }

  /** Every site whose customers work on the console of `site`, itself first. */
  static sellersIn(site: TenantRecord, sites: readonly TenantRecord[]): string[] {
    const host = CustomerConsole.hostIn(site, sites);
    const others = host ? sites.filter((other) => other.id !== site.id && CustomerConsole.hostIn(other, sites) === host) : [];
    return [site.id, ...others.map((other) => other.id)];
  }

  static async hostOf(tenants: { list(): Promise<TenantRecord[]> }, site: TenantRecord | null | undefined): Promise<string> {
    return site ? site.customerConsoleHosts()[0] ?? (site.circleId ? CustomerConsole.hostIn(site, await tenants.list()) : '') : '';
  }

  static async sellersOf(tenants: { list(): Promise<TenantRecord[]> }, site: TenantRecord): Promise<string[]> {
    return site.circleId ? CustomerConsole.sellersIn(site, await tenants.list()) : [site.id];
  }
}
