import { RequestContextUtils } from '@core/context/request-context';
import { SystemConstants } from '@core/constants/system.constants';
import { TenantMode } from '@core/tenant/tenant-mode';
import { AccountScope } from '@core/tenant/accounts/account-scope';

/**
 * Finding an account by what a person types.
 *
 * Inside a site the database already shows only that site's accounts (its scope's, and the console
 * accounts that work there), so the name alone identifies one. Outside any site the database shows
 * every account, so the question is about the console's.
 */
export class AccountDirectory {
  static findByEmail(db: any, email: string): Promise<any> {
    return db.findOne(SystemConstants.TABLE.USERS, AccountDirectory.where({ email }));
  }

  /**
   * The account a site keeps for this address, or null. A site's customers' console signs in the people
   * the site sold a workspace to — the site's own customers, whose accounts belong to the site and are
   * not found by {@link findByEmail} outside it. The session that follows is still narrowed to the
   * workspaces this site sold that account.
   */
  static findOnSite(db: any, email: string, site: { id: string; circleId: string } | null): Promise<any> {
    if (!site) return Promise.resolve(null);
    return db.findOne(SystemConstants.TABLE.USERS, { email, account_scope: AccountScope.forSite(site.id, site.circleId) });
  }

  /**
   * The account that holds roles for the person behind this one: its console account when the address
   * has one (one address is one person, and a role is always given to the console account), else itself.
   */
  static async roleHolderOf(db: any, userId: string): Promise<string> {
    const id = String(userId ?? '').trim();
    const user = id ? await db.withPlatformAdmin(() => db.findOne(SystemConstants.TABLE.USERS, { id: Number(id) })) : null;
    if (!user || user.accountScope === AccountScope.CONSOLE) return id;
    const holder = await db.withPlatformAdmin(() => db.findOne(SystemConstants.TABLE.USERS, { email: user.email, account_scope: AccountScope.CONSOLE }));
    return holder ? String(holder.id) : id;
  }

  static where(match: Record<string, unknown>): Record<string, unknown> {
    const insideSite = TenantMode.isEnabled() && String(RequestContextUtils.getTenantId() ?? '').trim();
    return !TenantMode.isEnabled() || insideSite ? match : { ...match, account_scope: AccountScope.CONSOLE };
  }
}
