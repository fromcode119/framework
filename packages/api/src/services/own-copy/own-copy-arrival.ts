import path from 'path';
import { BackupService, IPluginManagerInterface, Logger, OwnCopyContents, SystemConstants, TenantEnvironment, WorkspaceSale } from '@fromcode119/core';
import { OwnCopyCertificates } from '@api/services/own-copy/own-copy-certificates';
import { FirstSiteRestart } from '@api/services/tenants/first-site-restart';
import { TenantAdminService } from '@api/services/tenants/tenant-admin-service';

/**
 * Puts the site a package came with in place on its own server, as soon as that server has an owner.
 *
 * It runs in the api and not as a command: only the running server knows its plugins' tables and which record
 * points at which, and a server with no site yet has no site column on those tables until it is asked for one.
 * It waits for the end of the setup, because the first account is the one that owns the server, and tries again
 * at each start until there is a site. Once it is in, the archive's passphrase is forgotten.
 */
export class OwnCopyArrival {
  private static readonly ACTOR = { service: 'own-copy' };
  /** The guide in the package sends the owner here: one address, no second name to point at the server. */
  private static readonly CONSOLE_PATH = '/admin';

  private readonly logger = new Logger({ namespace: 'own-copy' });
  private readonly restart: FirstSiteRestart;
  private running = false;

  constructor(
    private readonly manager: Pick<IPluginManagerInterface, 'db' | 'hooks'>,
    private readonly sites: Pick<TenantAdminService, 'siteCount' | 'executeImport'>,
    restart?: FirstSiteRestart,
    private readonly certificates: Pick<OwnCopyCertificates, 'start'> = new OwnCopyCertificates(manager.db),
  ) {
    this.restart = restart ?? new FirstSiteRestart(() => this.sites.siteCount());
  }

  watch(): void {
    if (!OwnCopyContents.read()?.archive) return;
    this.manager.hooks.on('system:settings:updated', (payload: { keys?: string[] }) => {
      if (payload?.keys?.includes(SystemConstants.META_KEY.SETUP_COMPLETED)) void this.run();
    });
    void this.run();
  }

  /** True when the site was put in place now. */
  async run(): Promise<boolean> {
    if (this.running) return false;
    this.running = true;
    try {
      const contents = OwnCopyContents.read();
      if (!contents?.archive || !(await this.manager.db.count(SystemConstants.TABLE.USERS)) || (await this.sites.siteCount())) return false;
      const hosts = [contents.host, `www.${contents.host}`];
      const result = await this.sites.executeImport(path.join(BackupService.getBackupsDirectory(), contents.archive), {
        primaryHost: hosts[0], hostAliases: hosts.slice(1),
        environment: TenantEnvironment.PRODUCTION.value, visibility: 'public', consolePath: OwnCopyArrival.CONSOLE_PATH,
      }, OwnCopyArrival.ACTOR, contents.passphrase);
      await WorkspaceSale.end(this.manager.db, result.tenant.id);
      OwnCopyContents.write({ ...contents, archive: '', passphrase: '' });
      this.logger.info(`${contents.host} is in place: ${result.totalRows} record(s).`);
      await this.certificates.start(hosts, result.tenant.id).catch((error) => this.logger.warn(`Certificates for ${contents.host} are not obtained by themselves: ${(error as Error)?.message}`));
      await this.restart.afterSiteAdded({ id: 'own-copy' });
      return true;
    } catch (error) {
      this.logger.error(`The site this server came with could not be put in place: ${(error as Error)?.message}. It is tried again at the next start.`, error);
      return false;
    } finally {
      this.running = false;
    }
  }
}
