import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { ShownSites } from '@core/tenant/shown-site/shown-sites';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * Which main site each site stands under in a list of sites: `example.com` with `example.com/de`,
 * `shop.example.com` and the workspaces it sold.
 *
 * Read from what is already recorded, never from a site's name: the sale, the address a site is shown at,
 * its own domain. A site named by none of them is a main one.
 */
export class SiteFamilies {
  /** The list is asked for on every console page, and a sale is one read per workspace. */
  private static readonly SALE_KEPT_MS = 60_000;
  private static readonly sellers = new WeakMap<object, Map<string, { siteId: string; until: number }>>();

  constructor(private readonly db: any) {} // eslint-disable-line @typescript-eslint/no-explicit-any

  /** The entries with `under`: the id of the main site among THEM that holds each, '' for a main one. */
  async mark<T extends { id: string }>(entries: T[]): Promise<Array<T & { under: string }>> {
    const listed = new Set(entries.map((entry) => entry.id));
    const sites = (await TenantResolverService.shared(this.db).listActive()).filter((site) => listed.has(site.id));
    const holders = new Map<string, string>();
    for (const site of sites) holders.set(site.id, await this.holderOf(site, sites));
    return entries.map((entry) => ({ ...entry, under: SiteFamilies.mainOf(entry.id, holders) }));
  }

  private async holderOf(site: TenantRecord, sites: TenantRecord[]): Promise<string> {
    const seller = site.isWorkspace ? await this.sellerOf(site.id) : '';
    if (sites.some((entry) => entry.id === seller)) return seller;
    if (site.publicAddress) return sites.find((entry) => ShownSites.shows(entry, site))?.id ?? '';
    return SiteFamilies.domainHolder(site, sites);
  }

  /** The site on the domain this one's own address is a subdomain of; the nearest when several are. */
  private static domainHolder(site: TenantRecord, sites: TenantRecord[]): string {
    const host = site.primaryHost.trim().toLowerCase();
    const above = sites
      .filter((entry) => entry.id !== site.id && !entry.isWorkspace && !entry.publicAddress)
      .flatMap((entry) => entry.storefrontHosts().map((domain) => ({ id: entry.id, domain })))
      .filter(({ domain }) => host.endsWith(`.${domain}`))
      .sort((a, b) => b.domain.length - a.domain.length);
    return above[0]?.id ?? '';
  }

  /** One level only: what stands under a site that itself stands under another is listed in the topmost. */
  private static mainOf(id: string, holders: Map<string, string>): string {
    const passed = new Set([id]);
    let main = id;
    for (let next = holders.get(main); next; next = holders.get(main)) {
      if (passed.has(next)) return '';
      passed.add(next);
      main = next;
    }
    return main === id ? '' : main;
  }

  private async sellerOf(workspaceId: string): Promise<string> {
    const kept = SiteFamilies.sellers.get(this.db) ?? new Map<string, { siteId: string; until: number }>();
    SiteFamilies.sellers.set(this.db, kept);
    const known = kept.get(workspaceId);
    if (known && known.until > Date.now()) return known.siteId;
    const siteId = (await WorkspaceSale.read(this.db, workspaceId))?.sellerSiteId ?? '';
    kept.set(workspaceId, { siteId, until: Date.now() + SiteFamilies.SALE_KEPT_MS });
    return siteId;
  }
}
