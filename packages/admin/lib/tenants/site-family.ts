import { TenantOption } from '@/lib/tenants/tenant-option';

/** A main site and the ones listed in it: those at its paths, on its subdomains, and the workspaces it sold. */
export class SiteFamily {
  private constructor(readonly main: TenantOption, readonly members: TenantOption[]) {}

  /** How many can be opened here, the main one included. */
  get size(): number {
    return this.members.length + 1;
  }

  /** The ones at a path of the main address: a word each, so they stand side by side. */
  get paths(): TenantOption[] {
    return this.members.filter((site) => this.pathOf(site));
  }

  get others(): TenantOption[] {
    return this.members.filter((site) => !this.pathOf(site));
  }

  /** `/de` for `example.com/de` in `example.com`; '' for an address of another kind. */
  pathOf(site: TenantOption): string {
    return this.main.address && site.address.startsWith(`${this.main.address}/`) ? site.address.slice(this.main.address.length) : '';
  }

  /** The main sites by address, each with its own. A site whose main one is not in the list is a main one here. */
  static of(sites: TenantOption[]): SiteFamily[] {
    const byPlace = [...sites].sort((a, b) => a.place.localeCompare(b.place));
    const listed = new Set(sites.map((site) => site.id));
    return byPlace
      .filter((site) => !listed.has(site.under))
      .map((main) => new SiteFamily(main, byPlace.filter((site) => site.under === main.id)));
  }
}
