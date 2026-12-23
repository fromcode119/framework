import { IDatabaseManager, Sql } from '@fromcode119/database';
import { Logger } from '@core/logging';
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { RequestContextUtils } from '@core/context/request-context';
import { SiteLocaleAccess } from '@core/i18n/site-locale-access';
import { SeederCallableResolver } from '@core/database/seeder-callable-resolver';

export class Seeder {
  private logger = new Logger({ namespace: 'seeder' });
  private resolver = new SeederCallableResolver();

  constructor(private db: IDatabaseManager, private readonly platformLocale: () => string = () => '') {}

  async seed(filePath: string) {
    const absolutePath = path.resolve(filePath);
    if (!fs.existsSync(absolutePath)) {
      throw new Error(`Seed file not found: ${absolutePath}`);
    }

    this.logger.info(`Running seed from: ${absolutePath}...`);
    
    try {
      let loadedModule: any;
      const cacheBustedUrl = await this.buildCacheBustedFileUrl(absolutePath);
      const plainFileUrl = pathToFileURL(absolutePath).href;
      try {
        // Keep require first for commonjs and ts-node/tsx hook scenarios.
        this.clearRequireCache(absolutePath);
        loadedModule = require(absolutePath);
      } catch (requireErr: any) {
        this.logger.warn(`require() failed for seed file, trying dynamic import: ${requireErr.message}`);
        try {
          loadedModule = await import(cacheBustedUrl);
        } catch (importErr: any) {
          if (!this.shouldRetryPlainFileUrl(absolutePath, importErr)) {
            throw importErr;
          }

          this.logger.warn(
            `Dynamic import failed for cache-busted seed URL, retrying plain file URL: ${importErr.message}`,
          );
          loadedModule = await import(plainFileUrl);
        }
      }

      const resolved = this.resolver.resolveCallable(loadedModule);

      await resolved.callable(this.db, Sql.tag(), { locale: await this.siteLocale() });
      this.logger.info(`Seed completed successfully using ${resolved.sourceType}:${resolved.symbolName}.`);
    } catch (err: any) {
      const suffix = err?.code ? ` [${err.code}]` : '';
      this.logger.error(`Seed failed${suffix}: ${err.message}`);
      throw err;
    }
  }

  /**
   * The language the seeded site is kept in, so its starting data can be named in it: the site's own,
   * else the platform's. A seed that has no words in that language writes its default ones.
   */
  private async siteLocale(): Promise<string> {
    const stated = RequestContextUtils.getSiteLocale();
    if (stated) return stated;
    const tenantId = RequestContextUtils.getTenantId();
    if (tenantId) await SiteLocaleAccess.warm(tenantId);
    return SiteLocaleAccess.get(tenantId) || this.platformLocale();
  }

  private clearRequireCache(absolutePath: string): void {
    try {
      const resolvedPath = require.resolve(absolutePath);
      delete require.cache[resolvedPath];
    } catch {
      // Ignore unresolved entries. This only affects require()-loaded seeds.
    }
  }

  private async buildCacheBustedFileUrl(absolutePath: string): Promise<string> {
    const fileUrl = pathToFileURL(absolutePath);

    try {
      const stat = await fs.promises.stat(absolutePath);
      fileUrl.searchParams.set('mtime', String(Math.trunc(Number(stat.mtimeMs || Date.now()))));
    } catch {
      fileUrl.searchParams.set('ts', String(Date.now()));
    }

    return fileUrl.href;
  }

  private shouldRetryPlainFileUrl(absolutePath: string, error: any): boolean {
    const extension = path.extname(absolutePath).toLowerCase();
    if (extension !== '.ts' && extension !== '.tsx' && extension !== '.mts' && extension !== '.cts') {
      return false;
    }

    const message = String(error?.message || '').toLowerCase();
    const code = String(error?.code || '').toUpperCase();
    return code === 'ERR_MODULE_NOT_FOUND'
      || code === 'MODULE_NOT_FOUND'
      || message.includes('cannot find module')
      || message.includes('unknown file extension');
  }
}
