import { PluginTenantAccess, RequestContextUtils } from '@fromcode119/core';
import { IDatabaseManager } from '@fromcode119/database';

/**
 * The site a platform page stands over. The page's own data is the platform's, so no site is bound to
 * its requests, yet the console around it is still that site's: its menu, and its language.
 *
 * Read only through here, for exactly those two. `AdminTenantResolver` checked the account may enter it.
 */
export class SiteBehindPlatformPage {
  /** The site's id, or `''` when the request is no platform page or its session stands in no site. */
  static of(req: unknown): string {
    return String((req as { siteBehindPlatformPage?: unknown } | undefined)?.siteBehindPlatformPage ?? '').trim();
  }

  /** Runs `work` in that site; in the request's own scope when there is none. Request and database scope move together. */
  static async run<T>(req: unknown, db: IDatabaseManager, work: () => Promise<T>): Promise<T> {
    const siteId = SiteBehindPlatformPage.of(req);
    if (!siteId) return work();
    await PluginTenantAccess.warm(siteId);
    const store = RequestContextUtils.storage.getStore();
    return RequestContextUtils.storage.run({ ...store, tenantId: siteId }, () => db.withTenant(siteId, work));
  }
}
