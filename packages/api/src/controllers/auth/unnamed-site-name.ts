import { RequestContextUtils, SystemConstants, TenantResolverService, WorkspaceSale } from '@fromcode119/core';

/**
 * What the site a request belongs to is called when it has no name of its own, for everything that signs
 * with a name: the sign-in emails, the security notices, the entry in a person's authenticator app.
 *
 * A site signs with its address. A workspace a site sold signs with THAT site's name, the one its owner
 * bought from; one nobody sold is the platform's product and signs with the platform's name. `''` when
 * the request belongs to no site, or nothing above has a name.
 */
export class UnnamedSiteName {
  static async resolve(db: any): Promise<string> {
    const tenantId = String(RequestContextUtils.getTenantId() ?? '').trim();
    if (!tenantId) return '';
    const tenant = await TenantResolverService.shared(db).resolveById(tenantId);
    if (tenant && !tenant.isWorkspace) return tenant.primaryHost;
    const seller = tenant ? (await WorkspaceSale.read(db, tenant.id))?.sellerSiteId : '';
    return (seller ? await UnnamedSiteName.nameOf(db, seller) : '') || UnnamedSiteName.platformName(db);
  }

  private static async nameOf(db: any, siteId: string): Promise<string> {
    for (const key of [SystemConstants.META_KEY.PLATFORM_NAME, SystemConstants.META_KEY.SITE_NAME]) {
      const row = await db.withTenant(siteId, () => db.findOne(SystemConstants.TABLE.META, { key, tenant_id: siteId }));
      const name = String(row?.value ?? '').trim();
      if (name) return name;
    }
    return '';
  }

  /** The platform's own row: under the platform marker every site's row comes back too. */
  private static async platformName(db: any): Promise<string> {
    const rows = await db.withPlatformAdmin(() => db.find(SystemConstants.TABLE.META, { where: { key: SystemConstants.META_KEY.PLATFORM_NAME } }));
    const row = (Array.isArray(rows) ? rows : []).find((candidate: any) => (candidate?.tenant_id ?? null) === null);
    return String(row?.value ?? '').trim();
  }
}
