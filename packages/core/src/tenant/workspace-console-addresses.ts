import { WorkspaceSale } from '@core/tenant/workspace-sale';
import type { TenantRecord } from '@core/tenant/tenant-record';

/**
 * Where a sold workspace's console lives when its seller gives all its customers one address.
 *
 * A site with a customers' console (`app.product.com`) is the one address its customers use; a
 * workspace it sold has no address of its own: its host is left out of the routing map and the
 * certificate permit, so it answers nothing. A workspace sold by a site without one, or made by hand, keeps its own host.
 */
export class WorkspaceConsoleAddresses {
  /** Workspace id -> its seller's customers' console host, for every workspace that has one. */
  static async of(db: any, tenants: readonly TenantRecord[]): Promise<Map<string, string>> {
    const consoles = new Map<string, string>();
    const sellers = new Map(tenants.filter((tenant) => !tenant.isWorkspace).map((site) => [site.id, site.customerConsoleHosts()[0] ?? ''] as const));
    if (![...sellers.values()].some(Boolean)) return consoles;
    for (const workspace of tenants.filter((tenant) => tenant.isWorkspace)) {
      const sale = await WorkspaceSale.read(db, workspace.id);
      const host = sale ? sellers.get(sale.sellerSiteId) : '';
      if (host) consoles.set(workspace.id, host);
    }
    return consoles;
  }
}
