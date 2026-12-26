import { IDatabaseManager } from '@fromcode119/database';
import { CoercionUtils, PlatformCountryUtils, SystemConstants } from '@fromcode119/core';

/** A site's own settings as the platform writes them while it creates or changes the site from platform scope. */
export class TenantSiteSettings {
  constructor(private readonly db: IDatabaseManager) {}

  async write(tenantId: string, key: string, value: string): Promise<void> {
    await this.db.withTenant(tenantId, async () => {
      // The site's own row: the platform's is visible beside it for a setting a site inherits.
      const own = { key, tenant_id: tenantId };
      const existing = await this.db.findOne(SystemConstants.TABLE.META, own);
      if (existing) await this.db.update(SystemConstants.TABLE.META, own, { value, updated_at: new Date() });
      else await this.db.insert(SystemConstants.TABLE.META, { key, value, updated_at: new Date() });
    });
  }

  /**
   * Copies the seller's own country and languages, the console's among them; the new site's owner changes them in
   * Localization. Asked for by site, because the platform's own console language is visible here too.
   */
  async inheritLocale(tenantId: string, sellerId: string): Promise<void> {
    const keys = [PlatformCountryUtils.SETTING_KEY, ...PlatformCountryUtils.LANGUAGE_KEYS, SystemConstants.META_KEY.ADMIN_DEFAULT_LOCALE];
    const values = await this.db.withTenant(sellerId, async () => {
      const found: Array<[string, string]> = [];
      for (const key of keys) {
        const value = CoercionUtils.toString((await this.db.findOne(SystemConstants.TABLE.META, { key, tenant_id: sellerId }))?.value);
        if (value) found.push([key, value]);
      }
      return found;
    });
    for (const [key, value] of values) await this.write(tenantId, key, value);
  }
}
