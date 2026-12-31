import { TenantMode } from '@core/tenant/tenant-mode';
import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { ISharedAddress } from '@core/tenant/shown-site/interfaces/shared-address.interface';

/**
 * The sites that share one address: `example.com` and the sites shown under its paths (`example.com/de`).
 *
 * An outside service that knows the address by one entry (a payment notice, a sign-in return) sends its
 * answers to the site that owns the address, whichever of them asked. Only active sites of one circle count,
 * the same ones the gateway serves there.
 */
export class ShownSites {
  constructor(private readonly db: any) {} // eslint-disable-line @typescript-eslint/no-explicit-any

  /** The site whose address `siteId` is shown under, or null for a site on an address of its own. */
  async ownerOf(siteId: string): Promise<TenantRecord | null> {
    const sites = await this.sites();
    const site = sites.find((entry) => entry.id === siteId);
    return site ? sites.find((entry) => ShownSites.shows(entry, site)) ?? null : null;
  }

  /** The site shown at `path` of the address `ownerId` owns, or null. */
  async at(ownerId: string, path: string): Promise<TenantRecord | null> {
    const sites = await this.sites();
    const owner = sites.find((entry) => entry.id === ownerId);
    return owner ? sites.find((entry) => entry.publicAddress?.path === path && ShownSites.shows(owner, entry)) ?? null : null;
  }

  async addressOf(siteId: string): Promise<ISharedAddress> {
    const sites = await this.sites();
    const site = sites.find((entry) => entry.id === siteId);
    if (!site) return { path: '', shows: [] };
    const owned = sites.some((entry) => ShownSites.shows(entry, site));
    return {
      path: owned ? site.publicAddress!.path : '',
      shows: sites.filter((entry) => ShownSites.shows(site, entry)).map((entry) => entry.publicAddress!.path),
    };
  }

  private async sites(): Promise<TenantRecord[]> {
    return TenantMode.isEnabled() ? TenantResolverService.shared(this.db).listActive() : [];
  }

  /** Whether `site` is shown under a path of an address `owner` owns. */
  static shows(owner: TenantRecord, site: TenantRecord): boolean {
    return Boolean(site.publicAddress && site.circleId) && owner.id !== site.id && owner.circleId === site.circleId
      && owner.storefrontHosts().includes(site.publicAddress!.host);
  }
}
