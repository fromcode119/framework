import { CustomerConsole } from '@core/tenant/customer-console';
import { TenantRecord } from '@core/tenant/tenant-record';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * The console the owner of a sold site or workspace works in.
 *
 * A site that sells others may open them all on one console of its own (its customers' console). Its buyers
 * sign in there and nowhere else, so a console address sent to one of them must name that host: the sold
 * site's own host answers as its storefront, where the same path is a page that does not exist.
 */
export class SoldSiteConsole {
  /** That host, or '' for a tenant with a console host of its own, one nobody sold, or a seller with no such console. */
  static async hostOf(db: unknown, tenants: { resolveById(id: string): Promise<TenantRecord | null>; list(): Promise<TenantRecord[]> }, tenant: TenantRecord | null): Promise<string> {
    if (!tenant || tenant.adminHosts?.().length) return '';
    const sale = await WorkspaceSale.read(db, tenant.id);
    const seller = sale ? await tenants.resolveById(sale.sellerSiteId) : null;
    return CustomerConsole.hostOf(tenants, seller);
  }
}
