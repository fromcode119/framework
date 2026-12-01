import { CoercionUtils } from '@core/utils/coercion-utils';
import { SystemConstants } from '@core/constants/system.constants';
import { ScopedAccount } from '@core/tenant/accounts/scoped-account';
import { TenantMembership } from '@core/tenant/tenant-membership';
import { TenantMembershipService } from '@core/tenant/tenant-membership-service';
import type { AccountScopeMove } from '@core/tenant/accounts/account-scope-move';

/** Reads and writes accounts' scopes, on an unbound (owner) connection: it has to see every account. */
export class AccountScopeStore {
  constructor(private readonly db: any) {}

  async accounts(): Promise<ScopedAccount[]> {
    const users: Array<Record<string, unknown>> = await this.db.find(SystemConstants.TABLE.USERS, { limit: 0 });
    const memberships = new Map<string, TenantMembership[]>();
    for (const row of await this.db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { limit: 0 })) {
      const membership = TenantMembership.from(row);
      memberships.set(membership.userId, [...(memberships.get(membership.userId) ?? []), membership]);
    }
    const roles = new TenantMembershipService(this.db);
    const accounts: ScopedAccount[] = [];
    for (const user of users ?? []) {
      const id = CoercionUtils.toString(user.id);
      const own = memberships.get(id) ?? [];
      let staff = CoercionUtils.toBoolean(user.is_platform_admin);
      for (const membership of own) staff = staff || await roles.opensConsole(membership.tenantId, membership.roles);
      accounts.push(new ScopedAccount(
        id, CoercionUtils.toString(user.email), CoercionUtils.toString(user.username),
        CoercionUtils.toString(user.account_scope), staff, own.map((membership) => membership.tenantId),
      ));
    }
    return accounts;
  }

  async apply(moves: AccountScopeMove[]): Promise<void> {
    for (const move of moves) {
      await this.db.update(SystemConstants.TABLE.USERS, { id: Number(move.userId) }, { account_scope: move.scope });
    }
  }
}
