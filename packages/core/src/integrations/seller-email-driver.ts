import { IEmailDriver } from '@email/interfaces/email-driver.interface';
import { IEmailOptions } from '@email/interfaces/email-options.interface';
import { RequestContextUtils } from '@core/context/request-context';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * Mail of a workspace a site sold, sent the way the selling site sends its own.
 *
 * A sold workspace is run by somebody who bought a finished thing: nobody there enters a mail server, so
 * without this the enquiries its site takes and the messages its owner writes would reach no one. It
 * applies only while the workspace holds a plan from that site and has no mail of its own. The seller's
 * driver is asked for on every send, inside the seller's scope: the site can change its mail or withdraw
 * from the platform's server, and a copy kept here would not hear of it. The workspace never sees the
 * seller's settings.
 */
export class SellerEmailDriver implements IEmailDriver {
  constructor(
    private readonly db: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    private readonly sellerSiteId: string,
    private readonly driverFor: (siteId: string) => Promise<IEmailDriver>,
  ) {}

  async send(options: IEmailOptions): Promise<unknown> {
    return RequestContextUtils.storage.run({ tenantId: this.sellerSiteId }, () => this.db.withTenant(this.sellerSiteId, async () => (await this.driverFor(this.sellerSiteId)).send(options)));
  }

  /** The site whose mail this workspace uses, or null: nobody sold it, or it holds no plan from the seller. */
  static async sellerOf(db: any, workspaceId: string): Promise<string | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const sale = await WorkspaceSale.read(db, workspaceId).catch(() => null);
    if (!sale || sale.sellerSiteId === workspaceId) return null;
    return (await WorkspaceSale.readPlan(db, workspaceId).catch(() => null)) ? sale.sellerSiteId : null;
  }
}
