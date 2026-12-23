import { TenantOption } from '@/lib/tenants/tenant-option';

/** One way into a site: the tenant, and for a workspace which of its two consoles. */
export class SiteSwitcherRow {
  constructor(
    readonly site: TenantOption,
    readonly label: string,
    readonly detail: string,
    readonly mode: string,
    readonly selected: boolean,
  ) {}
}
