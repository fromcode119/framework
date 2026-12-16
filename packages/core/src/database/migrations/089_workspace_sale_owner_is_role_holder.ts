import { BaseMigration, IDatabaseManager } from '@fromcode119/database';
import { SystemConstants } from '@core/constants/system.constants';
import { AccountDirectory } from '@core/tenant/accounts/account-directory';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * A workspace sale names as owner the account that holds the workspace.
 *
 * A person who bought a workspace with a site account whose address also had a console account got the
 * workspace's membership on the console account (one address is one person, and roles go to the console
 * account), while the sale named the site account. Nothing then found the workspace for its owner: the
 * site's account page sent them to a console that would not let them in, and plans never reached it.
 * Each such sale is rewritten to name the console account that holds the membership; nothing else moves.
 *
 * Rolling safe: the running release reads the corrected owner the same way it reads any other.
 */
export class WorkspaceSaleOwnerIsRoleHolderMigration extends BaseMigration {
  readonly version = 89;
  readonly name = 'Workspace sale owner is the role holder';
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    if (!(await db.getColumns(SystemConstants.TABLE.TENANTS)).length) return;
    const tenants: Array<Record<string, unknown>> = await db.withPlatformAdmin(() => db.find(SystemConstants.TABLE.TENANTS, {}));
    for (const tenant of tenants ?? []) {
      const workspaceId = String(tenant?.id ?? '');
      const sale = workspaceId ? await WorkspaceSale.read(db, workspaceId) : null;
      if (!sale) continue;
      const holder = await AccountDirectory.roleHolderOf(db, sale.ownerUserId);
      // Only a sale whose named owner holds nothing there, and whose console account does.
      if (holder === sale.ownerUserId || await this.isMember(db, sale.ownerUserId, workspaceId)) continue;
      if (!(await this.isMember(db, holder, workspaceId))) continue;
      await new WorkspaceSale(sale.sellerSiteId, holder).write(db, workspaceId);
    }
  }

  private async isMember(db: IDatabaseManager, userId: string, tenantId: string): Promise<boolean> {
    const row = await db.withPlatformAdmin(() => db.findOne(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { user_id: userId, tenant_id: tenantId }));
    return Boolean(row);
  }
}
