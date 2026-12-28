import { TenantMode, TenantResolverService } from '@fromcode119/core';

/** What each site is called where the platform lists rows of many sites: its address, else its short name. */
export class SiteNames {
  static async read(db: any): Promise<Map<string, string>> {
    if (!TenantMode.isEnabled()) return new Map();
    const tenants = await TenantResolverService.shared(db).listActive();
    return new Map(tenants.map((tenant) => [tenant.id, tenant.address || tenant.slug]));
  }
}
