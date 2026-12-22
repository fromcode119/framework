import { IDatabaseManager } from '@fromcode119/database';
import {
  ApplicationUrlUtils, CoercionUtils, FrameworkEmailSenderService, Logger, PluginManager, RequestContextUtils,
  SiteBaseUrl, SystemConstants, TenantRecord, TenantVisibility, WorkspaceSale,
} from '@fromcode119/core';
import { SiteReadyEmailTemplate } from '@api/services/tenants/site-ready-email-template';
import { TenantSiteSettings } from '@api/services/tenants/tenant-site-settings';

/**
 * What an operator's change to a site that is not open yet means for the people waiting for it: the line its
 * visitors are shown, and, when a site built for a buyer is opened, telling that buyer it is ready.
 */
export class TenantSiteRelease {
  private static readonly logger = new Logger({ namespace: 'site-release' });

  constructor(private readonly db: IDatabaseManager, private readonly manager: PluginManager) {}

  /** The line a closed site shows its visitors; '' when none was written. */
  static async holdingMessage(db: IDatabaseManager, siteId: string): Promise<string> {
    const row = await db.withTenant(siteId, () => db.findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.HOLDING_MESSAGE }));
    return CoercionUtils.toString(row?.value);
  }

  async apply(before: TenantRecord, after: TenantRecord, holdingMessage: unknown): Promise<void> {
    if (holdingMessage !== undefined) {
      await new TenantSiteSettings(this.db).write(after.id, SystemConstants.META_KEY.HOLDING_MESSAGE, CoercionUtils.toString(holdingMessage).trim());
    }
    if (before.visibility !== TenantVisibility.PRIVATE || after.visibility === TenantVisibility.PRIVATE) return;
    const sale = await WorkspaceSale.read(this.db, after.id);
    if (!sale?.held) return;
    await new WorkspaceSale(sale.sellerSiteId, sale.ownerUserId, sale.buyerUserId, false).write(this.db, after.id);
    // The site is open either way: a mail that cannot be sent is reported, never a refused save.
    await this.tellBuyer(sale, after).catch((error: unknown) => TenantSiteRelease.logger.error(`The buyer of site "${after.id}" was not told it is ready`, error));
  }

  /** Sent as the SELLING site: its name, its sender and its language — the buyer knows nobody else. */
  private async tellBuyer(sale: WorkspaceSale, site: TenantRecord): Promise<void> {
    const address = await SiteBaseUrl.forSite(site.id, ApplicationUrlUtils.FRONTEND_APP);
    const owner = await this.db.withPlatformAdmin(() => this.db.findOne(SystemConstants.TABLE.USERS, { id: sale.buyerUserId }));
    const to = CoercionUtils.toString(owner?.email).trim();
    if (!to || !address) throw new Error(to ? 'the site has no address' : 'the buyer has no email address');
    await RequestContextUtils.storage.run({ tenantId: sale.sellerSiteId }, () => this.db.withTenant(sale.sellerSiteId, async () => {
      const meta = async (key: string) => CoercionUtils.toString((await this.db.findOne(SystemConstants.TABLE.META, { key }))?.value).trim();
      const appName = (await meta(SystemConstants.META_KEY.PLATFORM_NAME)) || (await meta(SystemConstants.META_KEY.SITE_NAME));
      const sender = await FrameworkEmailSenderService.resolve(this.manager.integrations, appName);
      if (!sender.identity) throw new Error(`no sender address is configured: ${FrameworkEmailSenderService.SETTING_HINT}`);
      const email = await SiteReadyEmailTemplate.build({ appName, firstName: CoercionUtils.toString(owner?.firstName || owner?.first_name).trim(), siteUrl: address, locale: await meta(SystemConstants.META_KEY.DEFAULT_LOCALE) });
      await this.manager.email.send({ to, from: sender.identity, ...email, template: 'site-ready' });
    }));
  }
}
