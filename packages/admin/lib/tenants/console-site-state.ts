import { TenantOption } from '@/lib/tenants/tenant-option';

/** The site a console page stands in and the ones it can go to, from `/auth/tenants/available`. */
export class ConsoleSiteState {
  private constructor(
    readonly multiTenant: boolean,
    /** The console's address is bound to one site: there is nowhere to switch to. */
    readonly locked: boolean,
    /** How a workspace was opened: as its own console, or configured in this one; '' for a site. */
    readonly mode: string,
    readonly sites: TenantOption[],
    /** The site stood in; on a platform page the one behind it. */
    readonly current: TenantOption | null,
    /** The sites opened last, newest first. */
    readonly recent: TenantOption[],
  ) {}

  static from(response: any): ConsoleSiteState {
    const sites = TenantOption.fromList(response?.tenants);
    const find = (id: unknown) => sites.find((site) => site.id === String(id ?? '')) ?? null;
    return new ConsoleSiteState(
      response?.multiTenant === true,
      response?.locked === true,
      String(response?.mode ?? ''),
      sites,
      find(response?.site),
      (Array.isArray(response?.recent) ? response.recent : []).map(find).filter((site: TenantOption | null): site is TenantOption => site !== null),
    );
  }
}
