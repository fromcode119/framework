import { BaseMigration, IDatabaseManager, IMigrationTenantScope, Sql } from '@fromcode119/database';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { SystemConstants } from '@core/constants/system.constants';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * A workspace sale whose owner was recorded empty gets it back.
 *
 * Sign-up read the new workspace's member from the membership row under a name that row does not carry,
 * so a workspace whose only member was the person who signed up was recorded with no owner. A sale with
 * no owner reads as no sale, so the selling site saw the person as owed a workspace still, and opening
 * the console made another one. The owner is chosen as sign-up chooses it: the buyer when the buyer is a
 * member, otherwise the workspace's only member. A sale with neither is left as it is.
 *
 * Rolling safe: the running release reads a sale with an owner exactly as it reads one it wrote itself.
 */
export class WorkspaceSaleOwnerRecordedMigration extends BaseMigration {
  readonly version = 93;
  readonly name = 'Workspace sale owner recorded';
  readonly rollingSafe = true;

  async up(db: IDatabaseManager, _sql: typeof Sql, tenants: IMigrationTenantScope): Promise<void> {
    // Each workspace's rows are behind its own row-level security, so they are read with it bound.
    await tenants.forEachTenant(async (workspaceId) => {
      if (!workspaceId) return;
      const row: any = await db.findOne(SystemConstants.TABLE.META, { key: WorkspaceSale.SALE_KEY, tenant_id: workspaceId });
      const value = WorkspaceSaleOwnerRecordedMigration.json(row?.value);
      const seller = CoercionUtils.toString(value?.sellerSiteId).trim();
      const buyer = CoercionUtils.toString(value?.buyerUserId).trim();
      if (!seller || CoercionUtils.toString(value?.ownerUserId).trim()) return;
      const owner = await this.ownerOf(db, workspaceId, buyer);
      if (owner) await new WorkspaceSale(seller, owner, buyer || owner).write(db, workspaceId);
    });
  }

  /** The buyer when the buyer is a member, otherwise the only member; '' when neither holds. */
  private async ownerOf(db: IDatabaseManager, workspaceId: string, buyer: string): Promise<string> {
    const rows: any[] = await db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { tenant_id: workspaceId } });
    // A migration reads rows as stored, column names included.
    const members = (Array.isArray(rows) ? rows : []).map((member) => CoercionUtils.toString(member?.user_id)).filter(Boolean);
    if (buyer && members.includes(buyer)) return buyer;
    return members.length === 1 ? members[0] : '';
  }

  private static json(value: unknown): Record<string, unknown> | null {
    if (value && typeof value === 'object') return value as Record<string, unknown>;
    try {
      return JSON.parse(CoercionUtils.toString(value));
    } catch {
      return null;
    }
  }
}
