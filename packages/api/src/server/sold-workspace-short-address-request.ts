import { ApiPathUtils, ExtensionShortPaths, SoldWorkspaceShortAddress, TenantRecord, TenantResolverService } from '@fromcode119/core';
import { IShortPathClaimant } from '@fromcode119/core';

/**
 * A short address of a workspace a site sold, opened on that site's own domain (`/r/<key>/<code>`, see
 * SoldWorkspaceShortAddress): the request belongs to the workspace the key names, and the extension must
 * see its own `/r/<code>`. Every other request stays with the site its host names.
 */
export class SoldWorkspaceShortAddressRequest {
  constructor(
    private readonly db: unknown,
    private readonly tenants: TenantResolverService,
    private readonly plugins: () => Iterable<IShortPathClaimant>,
  ) {}

  /** The workspace this request is for, with the key taken out of its path; null to keep `tenant`. */
  async workspaceFor(req: any, tenant: TenantRecord): Promise<TenantRecord | null> {
    if (tenant.isWorkspace) return null;
    const split = SoldWorkspaceShortAddress.split(String(req.url || ''), ApiPathUtils.pluginPath(''), ExtensionShortPaths.fromPlugins(this.plugins()));
    if (!split) return null;
    const workspace = await SoldWorkspaceShortAddress.workspaceFor(this.db, tenant, split.key, await this.tenants.listActive());
    if (!workspace) return null;
    req.url = split.url;
    req.originalUrl = split.url;
    return workspace;
  }
}
