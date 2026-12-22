import { SystemConstants } from '@core/constants/system.constants';
import { RequestContextUtils } from '@core/context/request-context';
import { Logger } from '@core/logging';
import { StoredMediaName } from '@core/media/stored-media-name';

/**
 * Removes a file that still sits in the shared uploads directory, for the site that owns it.
 *
 * Every site reads that directory, so a name alone proves nothing: a site could ask to delete another's
 * file. Two things must hold. The request is for the OLDEST site — the deployment that became a
 * platform, the only one whose files were written before sites had directories — and no other site's
 * media row refers to the name. Anything else leaves the file where it is, and says so in the log: it may
 * still be served at /uploads.
 */
export class SharedMediaFile {
  private static readonly logger = new Logger({ namespace: 'shared-media-file' });

  static async release(db: any, storage: { removeShared?(filepath: string, space?: string): Promise<void> }, filepath: string, space?: string): Promise<void> {
    const siteId = String(RequestContextUtils.getTenantId() ?? '').trim();
    const name = StoredMediaName.of(filepath);
    if (!siteId || !name || !storage.removeShared) return;
    const owned = await db.withPlatformAdmin(async () => {
      const [oldest] = await db.find(SystemConstants.TABLE.TENANTS, { orderBy: { createdAt: 'asc' }, limit: 1 });
      if (String(oldest?.id ?? '') !== siteId) return false;
      for (const column of ['path', 'optimizedPath']) {
        const rows = await db.find(SystemConstants.TABLE.MEDIA, { where: { [column]: { in: StoredMediaName.spellings(name) } } });
        if (rows.some((row: any) => String(row.tenantId ?? row.tenant_id ?? '') !== siteId)) return false;
      }
      return true;
    });
    if (owned) await storage.removeShared(name, space);
    else SharedMediaFile.logger.warn(`Site "${siteId}" did not remove "${name}" from the shared uploads directory: it is not this site's alone. If the file is there, it is still served.`);
  }
}
