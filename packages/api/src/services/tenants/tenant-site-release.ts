import { IDatabaseManager } from '@fromcode119/database';
import {
  ApplicationUrlUtils, CoercionUtils, FrameworkEmailSenderService, Logger, PluginManager, RequestContextUtils,
  SiteBaseUrl, SiteClockAccess, SiteOpening, SystemConstants, TenantRecord, TenantVisibility, WorkspaceSale,
} from '@fromcode119/core';
import { SiteReadyEmailTemplate } from '@api/services/tenants/site-ready-email-template';
import { TenantSiteSettings } from '@api/services/tenants/tenant-site-settings';

/**
 * What an operator's change to a site that is not open yet means for the people waiting for it: the line its
 * visitors are shown, and, when a site built for a buyer is opened, telling that buyer it is ready.
 */
export class TenantSiteRelease {
  /** Called on the selling site when a site it sold is opened to visitors for the first time. */
  static readonly OPENED = 'tenants:sold-workspace-opened';
  private static readonly logger = new Logger({ namespace: 'site-release' });

  constructor(private readonly db: IDatabaseManager, private readonly manager: PluginManager) {}

  async apply(before: TenantRecord, after: TenantRecord, holding: { message?: unknown; stage?: unknown; readyAt?: unknown }): Promise<void> {
    const settings = new TenantSiteSettings(this.db);
    if (holding.message !== undefined) await settings.write(after.id, SystemConstants.META_KEY.HOLDING_MESSAGE, CoercionUtils.toString(holding.message).trim());
    if (holding.stage !== undefined) await settings.write(after.id, SystemConstants.META_KEY.HOLDING_STAGE, CoercionUtils.toString(holding.stage).trim());
    if (holding.readyAt !== undefined) await settings.write(after.id, SystemConstants.META_KEY.HOLDING_READY_AT, SiteOpening.moment(holding.readyAt));
    if (before.visibility !== TenantVisibility.PRIVATE || after.visibility === TenantVisibility.PRIVATE) return;
    const sale = await WorkspaceSale.read(this.db, after.id);
    if (!sale || (!sale.held && !sale.closedFrom)) return;
    await sale.with({ held: false, closedFrom: '' }).write(this.db, after.id);
    // Closed when the plan ended and opened again by hand: nobody is waiting to be told it is ready.
    if (!sale.held) return;
    const freeUntil = await this.announce(sale, after);
    // The site is open either way: a mail that cannot be sent is reported, never a refused save.
    await this.tellBuyer(sale, after, freeUntil).catch((error: unknown) => TenantSiteRelease.logger.error(`The buyer of site "${after.id}" was not told it is ready`, error));
  }

  /** Tells the selling site's plugins, in its own scope: what they count from the day a site is ready starts now. A plugin that gives free days answers with `freeUntil`; '' when nobody does. */
  private async announce(sale: WorkspaceSale, site: TenantRecord): Promise<string> {
    const answer = await RequestContextUtils.storage.run({ tenantId: sale.sellerSiteId }, () => this.db.withTenant(sale.sellerSiteId, () =>
      this.manager.hooks.call(TenantSiteRelease.OPENED, { workspaceId: site.id, buyerUserId: sale.buyerUserId, freeUntil: '' })));
    return SiteOpening.moment(answer?.freeUntil);
  }

  /** Sent as the SELLING site: its name, its sender and its language — the buyer knows nobody else. */
  private async tellBuyer(sale: WorkspaceSale, site: TenantRecord, freeUntil: string): Promise<void> {
    const address = await SiteBaseUrl.forSite(site.id, ApplicationUrlUtils.FRONTEND_APP);
    const owner = await this.db.withPlatformAdmin(() => this.db.findOne(SystemConstants.TABLE.USERS, { id: sale.buyerUserId }));
    const to = CoercionUtils.toString(owner?.email).trim();
    if (!to || !address) throw new Error(to ? 'the site has no address' : 'the buyer has no email address');
    await RequestContextUtils.storage.run({ tenantId: sale.sellerSiteId }, () => this.db.withTenant(sale.sellerSiteId, async () => {
      const meta = async (key: string) => CoercionUtils.toString((await this.db.findOne(SystemConstants.TABLE.META, { key }))?.value).trim();
      const appName = (await meta(SystemConstants.META_KEY.PLATFORM_NAME)) || (await meta(SystemConstants.META_KEY.SITE_NAME));
      const sender = await FrameworkEmailSenderService.resolve(this.manager.integrations, appName);
      if (!sender.identity) throw new Error(`no sender address is configured: ${FrameworkEmailSenderService.SETTING_HINT}`);
      const clock = await SiteClockAccess.read(sale.sellerSiteId);
      const day = freeUntil && new Date(freeUntil).toLocaleDateString(clock.language || undefined, { day: 'numeric', month: 'long', timeZone: clock.timeZone });
      const email = await SiteReadyEmailTemplate.build({ appName, firstName: CoercionUtils.toString(owner?.firstName || owner?.first_name).trim(), siteUrl: address, freeUntil: day, locale: await meta(SystemConstants.META_KEY.DEFAULT_LOCALE) });
      await this.manager.email.send({ to, from: sender.identity, ...email, template: 'site-ready' });
    }));
  }
}
