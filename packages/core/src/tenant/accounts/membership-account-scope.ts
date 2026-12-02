import { CoercionUtils } from '@core/utils/coercion-utils';
import { SystemConstants } from '@core/constants/system.constants';
import { AccountScope } from '@core/tenant/accounts/account-scope';

/**
 * What a new membership does to an account's scope: an account given a role that opens a console
 * becomes a console account, and no site ends up with two accounts answering to one email.
 */
export class MembershipAccountScope {
  constructor(private readonly db: any) {}

  /** Checked before the membership is written, so a refusal leaves nothing behind. */
  async ensureMayJoin(userId: string, siteId: string, becomesStaff: boolean): Promise<void> {
    const account = await this.read(userId);
    if (!account) return;
    const email = CoercionUtils.toString(account.email);
    const scope = CoercionUtils.toString(account.account_scope);
    if (!becomesStaff && scope !== AccountScope.CONSOLE) return;
    if (scope !== AccountScope.CONSOLE
      && await this.db.findOne(SystemConstants.TABLE.USERS, { email, account_scope: AccountScope.CONSOLE })) {
      throw new Error(`Refused: a console account with the email "${email}" already exists. Give the role to that account.`);
    }
    const site = await this.db.findOne(SystemConstants.TABLE.TENANTS, { id: siteId });
    const siteScope = AccountScope.forSite(siteId, CoercionUtils.toString(site?.circle_id));
    const local = await this.db.findOne(SystemConstants.TABLE.USERS, { email, account_scope: siteScope });
    if (local && CoercionUtils.toString(local.id) !== CoercionUtils.toString(userId)) {
      throw new Error(`Refused: this site already has another account with the email "${email}".`);
    }
  }

  async makeConsole(userId: string): Promise<void> {
    const account = await this.read(userId);
    if (!account || CoercionUtils.toString(account.account_scope) === AccountScope.CONSOLE) return;
    await this.db.update(SystemConstants.TABLE.USERS, { id: account.id }, { account_scope: AccountScope.CONSOLE });
  }

  /** `null` for an id no account has (and for a database without account scopes, in tests). */
  private async read(userId: string): Promise<Record<string, unknown> | null> {
    const id = CoercionUtils.toRelationId(userId);
    if (id === null) return null;
    const account = await this.db.findOne(SystemConstants.TABLE.USERS, { id });
    return account?.account_scope ? account : null;
  }
}
