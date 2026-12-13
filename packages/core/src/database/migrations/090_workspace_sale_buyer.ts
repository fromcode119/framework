import { BaseMigration, IDatabaseManager } from '@fromcode119/database';
import { SystemConstants } from '@core/constants/system.constants';
import { AccountScope } from '@core/tenant/accounts/account-scope';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * A workspace sale names the selling site's account that bought it, beside the account that holds it.
 *
 * Migration 89 made a sale name the console account that holds the workspace, which the console's sign-in
 * needs. The selling site keeps its plans and payments under its own account, though, so a plan bought
 * there no longer reached the workspace, and the plan sweep found no subscription for the console account
 * and handed the workspace the default plan. Each sale held by a console account is given back its buyer:
 * the selling site's account with the same address, and only when the person proved that address on it
 * themselves (the emailed link or a sign-in provider) — never on an address alone.
 *
 * Rolling safe: the running release reads a sale without a buyer as bought by its owner, as before.
 */
export class WorkspaceSaleBuyerMigration extends BaseMigration {
  readonly version = 90;
  readonly name = 'Workspace sale buyer';
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    if (!(await db.getColumns(SystemConstants.TABLE.TENANTS)).length) return;
    const tenants: Array<Record<string, unknown>> = await db.withPlatformAdmin(() => db.find(SystemConstants.TABLE.TENANTS, {}));
    const byId = new Map((tenants ?? []).map((tenant) => [String(tenant?.id ?? ''), tenant]));
    for (const workspaceId of byId.keys()) {
      const sale = workspaceId ? await WorkspaceSale.read(db, workspaceId) : null;
      if (!sale || sale.buyerUserId !== sale.ownerUserId) continue;
      const seller = byId.get(sale.sellerSiteId);
      if (!seller) continue;
      const buyer = await this.provenSiteAccount(db, sale.ownerUserId, seller);
      if (buyer) await new WorkspaceSale(sale.sellerSiteId, sale.ownerUserId, buyer).write(db, workspaceId);
    }
  }

  /** The selling site's account with the console owner's address, when its owner proved that address on it. */
  private async provenSiteAccount(db: IDatabaseManager, ownerId: string, seller: Record<string, unknown>): Promise<string> {
    const owner: any = await db.withPlatformAdmin(() => db.findOne(SystemConstants.TABLE.USERS, { id: Number(ownerId) }));
    const email = String(owner?.email ?? '').trim().toLowerCase();
    if (!email || owner?.accountScope !== AccountScope.CONSOLE) return '';
    const circle = String(seller.circleId ?? seller.circle_id ?? '').trim();
    const scope = circle ? `circle:${circle}` : `site:${String(seller.id)}`;
    const account: any = await db.withPlatformAdmin(() => db.findOne(SystemConstants.TABLE.USERS, { email: owner.email, account_scope: scope }));
    if (!account) return '';
    const proofs: any[] = await db.withPlatformAdmin(() => db.find(SystemConstants.TABLE.META, { where: { key: `user:${account.id}:email_proven` } }));
    const proven = (Array.isArray(proofs) ? proofs : []).some((row) => [null, undefined, String(seller.id)].includes(row?.tenant_id ?? row?.tenantId ?? null)
      && String(row?.value ?? '').trim().toLowerCase() === email);
    return proven ? String(account.id) : '';
  }
}
