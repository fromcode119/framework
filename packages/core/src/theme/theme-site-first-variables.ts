import { SystemConstants } from '@core/constants/system.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { TenantThemeStateService } from '@core/theme/tenant-theme-state-service';

/**
 * The values a theme's seed gives its variables on a site it is seeding: the business's name where the theme's
 * own default names somebody else. They land in the site's saved Appearance settings, where the operator sees
 * and changes them. A variable the site has saved already is left as it is.
 */
export class ThemeSiteFirstVariables {
  /** Returns whether anything was saved; outside a site there is no row of its own to save to. */
  static async save(db: any, themeSlug: string, variables: Record<string, string>): Promise<boolean> {
    const tenantId = RequestContextUtils.getTenantId();
    if (!tenantId) return false;
    const rows: any[] = await db.find(SystemConstants.TABLE.TENANT_THEMES, { where: { tenant_id: tenantId, theme_slug: themeSlug } });
    const saved = ThemeSiteFirstVariables.read(rows?.[0]?.config);
    const merged = { ...saved, variables: { ...variables, ...ThemeSiteFirstVariables.read(saved.variables) } };
    await new TenantThemeStateService(db).saveConfig(tenantId, themeSlug, merged);
    return true;
  }

  /** `config` is an object on Postgres and text on SQLite. */
  private static read(value: unknown): Record<string, any> {
    if (value && typeof value === 'object') return value as Record<string, any>;
    return value ? JSON.parse(String(value)) : {};
  }
}
