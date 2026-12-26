import { CustomerConsole } from '@core/tenant/customer-console';
import { WorkspaceSale } from '@core/tenant/workspace-sale';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { SiteBaseUrl } from '@core/tenant/site-base-url';
import { ApplicationUrlUtils } from '@core/utils/application-url-utils';
import { TenantRecord } from '@core/tenant/tenant-record';

/**
 * Where a sold workspace's console lives when its seller gives all its customers one address.
 *
 * A site with a customers' console (`app.product.com`) is the one address its customers use; a
 * workspace it sold has no address of its own: its host answers only the short addresses it already
 * sent out (`TenantRoute.shortPathsOnly`), and its new ones go out on the seller's domain
 * (`SoldWorkspaceShortAddress`). A workspace sold by a site without one, or made by hand, keeps its own host.
 */
export class WorkspaceConsoleAddresses {
  /** The address the buyer of the sold site `siteId` signs in at: their seller's customers' console, or '' when there is none. */
  static async urlFor(db: any, siteId: string): Promise<string> {
    const sale = await WorkspaceSale.read(db, siteId);
    const tenants = TenantResolverService.shared(db);
    const host = sale ? await CustomerConsole.hostOf(tenants, await tenants.resolveById(sale.sellerSiteId)) : '';
    const base = sale && host ? await SiteBaseUrl.forSite(sale.sellerSiteId, ApplicationUrlUtils.FRONTEND_APP) : '';
    if (!host || !base) return '';
    const url = new URL(base);
    url.hostname = host;
    return url.origin;
  }

  /** Workspace id -> its seller's customers' console host, for every workspace that has one. */
  static async of(db: any, tenants: readonly TenantRecord[]): Promise<Map<string, string>> {
    const consoles = new Map<string, string>();
    const sellers = new Map(tenants.filter((tenant) => !tenant.isWorkspace).map((site) => [site.id, CustomerConsole.hostIn(site, tenants)] as const));
    if (![...sellers.values()].some(Boolean)) return consoles;
    for (const workspace of tenants.filter((tenant) => tenant.isWorkspace)) {
      const sale = await WorkspaceSale.read(db, workspace.id);
      const host = sale ? sellers.get(sale.sellerSiteId) : '';
      if (host) consoles.set(workspace.id, host);
    }
    return consoles;
  }
}
