import { randomUUID } from 'crypto';
import { IDatabaseManager } from '@fromcode119/database';
import { SystemConstants } from '@core/constants/system.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { TenantMode } from '@core/tenant/tenant-mode';

/**
 * A site's PERMANENT key: the one name for a site that is safe to store.
 *
 * `context.tenants.current()` is not. It is null on a deployment with one site and becomes that site's
 * id once a second one is added, and an id can be changed afterwards. A plugin that filed its records
 * under "current, or a word of my own" stopped finding them on that day and showed an empty screen.
 *
 * The key lives in the site's own settings. A deployment with one site keeps it on the row with no
 * owner, which adoption copies to the first site, and an export carries it, so the same site answers
 * the same key through all three.
 */
export class SiteKey {
  static readonly KEY = 'site_key';

  /** Null only where sites are on and no site is bound (boot, a platform task). */
  static async current(db: IDatabaseManager): Promise<string | null> {
    if (TenantMode.isEnabled() && !RequestContextUtils.getTenantId()) return null;
    const stored = await SiteKey.read(db);
    if (stored) return stored;
    try {
      await db.insert(SystemConstants.TABLE.META, { key: SiteKey.KEY, value: randomUUID() });
    } catch (error) {
      // Two first callers at once: the other one's key is the site's key.
      const winner = await SiteKey.read(db);
      if (winner) return winner;
      throw error;
    }
    return SiteKey.read(db);
  }

  private static async read(db: IDatabaseManager): Promise<string | null> {
    const row = await db.findOne(SystemConstants.TABLE.META, { key: SiteKey.KEY });
    return row?.value ? String(row.value) : null;
  }
}
