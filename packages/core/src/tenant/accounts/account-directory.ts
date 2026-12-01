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

  static where(match: Record<string, unknown>): Record<string, unknown> {
    const insideSite = TenantMode.isEnabled() && String(RequestContextUtils.getTenantId() ?? '').trim();
    return !TenantMode.isEnabled() || insideSite ? match : { ...match, account_scope: AccountScope.CONSOLE };
  }
}
