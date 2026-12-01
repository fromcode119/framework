import { AccountScope } from '@core/tenant/accounts/account-scope';
import { AccountScopeMove } from '@core/tenant/accounts/account-scope-move';
import type { ScopedAccount } from '@core/tenant/accounts/scoped-account';

/**
 * Where every account belongs, given the scope each site now has.
 *
 * Staff are console accounts. Anyone else belongs to the one scope all their sites share; an account
 * used on sites that share none stays with the console, which every one of its memberships still sees.
 * An account with no site stays where it is, unless nothing has that scope any more.
 */
export class AccountScopePlan {
  private constructor(readonly moves: AccountScopeMove[], readonly clashes: string[]) {}

  /** `siteScopes`: site id -> the scope that site has after the change. */
  static for(accounts: ScopedAccount[], siteScopes: Map<string, string>): AccountScopePlan {
    const live = new Set(siteScopes.values());
    const taken = new Map<string, ScopedAccount>();
    const moves: AccountScopeMove[] = [];
    const clashes = new Set<string>();
    for (const account of accounts) {
      const target = AccountScopePlan.target(account, siteScopes, live);
      if (target !== account.scope) moves.push(new AccountScopeMove(account.id, target));
      for (const name of [['email', account.email], ['username', account.username]]) {
        if (!name[1]) continue;
        const key = `${target} ${name[0]} ${name[1].toLowerCase()}`;
        const other = taken.get(key);
        // Two accounts that already share a scope and a name are not made by this change.
        if (other && (other.scope !== account.scope || target !== account.scope)) clashes.add(name[1]);
        taken.set(key, account);
      }
    }
    return new AccountScopePlan(moves, [...clashes].sort());
  }

  private static target(account: ScopedAccount, siteScopes: Map<string, string>, live: Set<string>): string {
    if (account.staff) return AccountScope.CONSOLE;
    const scopes = new Set(account.siteIds.map((id) => siteScopes.get(id)).filter((scope): scope is string => Boolean(scope)));
    if (scopes.size === 1) return [...scopes][0];
    if (scopes.size > 1) return AccountScope.CONSOLE;
    return live.has(account.scope) ? account.scope : AccountScope.CONSOLE;
  }
}
