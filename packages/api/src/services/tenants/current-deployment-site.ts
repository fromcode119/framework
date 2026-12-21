import { IDatabaseManager } from '@fromcode119/database';
import {
  ApplicationDomainSettingsUtils,
  PlatformSettingsService,
  StandaloneSitePolicy,
  StringUtils,
  SystemConstants,
  TenantEnvironment,
  TenantKind,
  TenantTableDescriptor,
  TenantVisibility,
} from '@fromcode119/core';

/**
 * The site a SINGLE-SITE deployment already is, read from its own settings.
 *
 * Adding a second site to such a deployment used to be two jobs: adopt the running shop as a site by
 * typing its identity into a form, then create the new one. Skipping the first made the shop vanish —
 * its rows have no owner, and with sites on, an unowned row is visible to nobody. Everything the form
 * asked for is already in General settings, so it is read from there instead:
 *
 * - the primary host is the storefront URL's host, and the domain aliases stay its aliases;
 * - it stays open exactly as it is now: indexed → public, not indexed → unlisted, never private;
 * - it keeps the environment it has (`site_environment`), so a production shop goes on sending;
 * - it takes NO console path. Its console path today is the platform console's own address, and that
 *   address must go on opening the console for every site, with the site switcher — the route map keeps
 *   it on the platform console (`TenantRouteMap.build`).
 *
 * Its name is the storefront host without `www.` and the top-level domain (`shop.example.com` →
 * `shop-example`); it can be renamed afterwards like any site.
 */
export class CurrentDeploymentSite {
  constructor(private readonly db: IDatabaseManager) {}

  /** Null when the deployment has no storefront of its own, or no rows a site would own — nothing to keep. */
  async identity(tables: TenantTableDescriptor[]): Promise<Record<string, unknown> | null> {
    const frontend = ApplicationDomainSettingsUtils.normalizeHostname(await PlatformSettingsService.getSetting(SystemConstants.META_KEY.FRONTEND_URL));
    if (!frontend) return null;
    if (!(await this.holdsRows(tables))) return null;
    const aliases = ApplicationDomainSettingsUtils.parseDomainAliases(await this.unownedSetting(SystemConstants.META_KEY.DOMAIN_ALIASES))
      .filter((alias) => alias && alias !== frontend);
    const slug = CurrentDeploymentSite.slugOf(frontend);
    return {
      id: slug,
      slug,
      kind: TenantKind.SITE.value,
      primaryHost: frontend,
      hostAliases: aliases,
      visibility: ((await StandaloneSitePolicy.isIndexable()) ? TenantVisibility.PUBLIC : TenantVisibility.UNLISTED).value,
      environment: ((await StandaloneSitePolicy.isProduction()) ? TenantEnvironment.PRODUCTION : TenantEnvironment.NON_PRODUCTION).value,
      consolePath: '',
    };
  }

  static slugOf(host: string): string {
    const labels = host.replace(/^www\./, '').split('.').filter(Boolean);
    const named = labels.length > 1 ? labels.slice(0, -1) : labels;
    return StringUtils.slugify(named.join('-'), 'site');
  }

  /**
   * A SITE-scoped setting of a deployment that has no sites yet: its value is the row with no owner,
   * which becomes the first site's own copy on adoption. The platform reader refuses site keys.
   */
  private async unownedSetting(key: string): Promise<string | null> {
    const rows = await this.db.queryRaw(`SELECT value FROM "${SystemConstants.TABLE.META}" WHERE key = $1 AND tenant_id IS NULL LIMIT 1`, [key]);
    const value = rows?.[0]?.value;
    return value === undefined || value === null ? null : String(value);
  }

  /** Whether any site table holds a row with no owner — the content a site must take over. Settings do not count. */
  private async holdsRows(tables: TenantTableDescriptor[]): Promise<boolean> {
    for (const table of tables) {
      if (!table.hasTenantColumn) continue;
      if (table.name === SystemConstants.TABLE.META || table.name === SystemConstants.TABLE.PLUGIN_SETTINGS) continue;
      if ((await this.db.tenantIsolation.countUnassigned(table.name)) > 0) return true;
    }
    return false;
  }
}
