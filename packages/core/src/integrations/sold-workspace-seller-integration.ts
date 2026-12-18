import { Logger } from '@core/logging';
import { RequestContextUtils } from '@core/context/request-context';
import { WorkspaceSale } from '@core/tenant/workspace-sale';
import { IntegrationRegistry } from '@core/integrations/integration-registry';

/**
 * The selling site's instance of an integration, for a workspace it sold that has none of its own.
 *
 * Only for a type that declares `soldWorkspacesUseSeller`: a service the site sells as part of a plan. The
 * site's stored configuration is read on its own tenant-bound connection, exactly as for the site's own
 * requests, and only the instance made from it reaches the workspace; the workspace's connection never
 * sees the site's rows. Null when the type does not allow it, the workspace has its own, nobody sold it, it
 * holds no plan from the site, or the site has none either. The caller must not keep the instance: the site
 * can change its configuration and the plan can end, and neither forgets a copy kept under the workspace.
 */
export class SoldWorkspaceSellerIntegration {
  constructor(
    private readonly db: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    private readonly registry: IntegrationRegistry,
  ) {}

  async instance<T>(type: string, preferStored: boolean, context: { projectRoot?: string; logger?: Logger }): Promise<T | null> {
    const workspace = RequestContextUtils.getTenantId();
    if (!workspace || !this.registry.getTypeSummary(type)?.soldWorkspacesUseSeller) return null;
    if (!(await this.registry.isUnconfigured(type, preferStored))) return null;
    const sale = await WorkspaceSale.read(this.db, workspace).catch(() => null);
    if (!sale || sale.sellerSiteId === workspace) return null;
    // The service comes with a plan the site granted; a workspace whose plan was taken away gets none.
    if (!(await WorkspaceSale.readPlan(this.db, workspace).catch(() => null))) return null;
    return RequestContextUtils.storage.run({ tenantId: sale.sellerSiteId }, () => this.db.withTenant(sale.sellerSiteId, async () => {
      if (await this.registry.isUnconfigured(type, preferStored)) return null;
      return (await this.registry.instantiate<T>(type, { preferStored, context })).instance;
    }));
  }
}
