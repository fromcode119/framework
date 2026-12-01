import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';
import { AccountScope } from '@core/tenant/accounts/account-scope';
import { AccountScopePlan } from '@core/tenant/accounts/account-scope-plan';
import { AccountScopeStore } from '@core/tenant/accounts/account-scope-store';
import { AccountScopeSql } from '@core/tenant/accounts/account-scope-sql';
import { TenantRecord } from '@core/tenant/tenant-record';

/**
 * Every account gets a scope, an email becomes unique within it instead of across the platform, and
 * on Postgres a site's connection sees only the accounts that belong on that site.
 *
 * NOT rolling safe: the running release looks accounts up by email alone.
 */
export class AccountScopesMigration extends BaseMigration {
  readonly version = 80;
  readonly name = 'Account scopes';

  async up(db: IDatabaseManager): Promise<void> {
    const type = PortableColumnTypes.for(db.dialect);
    const columns = (await db.getColumns('users')).map((name) => name.toLowerCase());
    if (!columns.length) return;
    if (!columns.includes('account_scope')) {
      await db.execute(Sql.raw(`ALTER TABLE users ADD COLUMN account_scope ${type.key} NOT NULL DEFAULT '${AccountScope.CONSOLE}'`));
    }
    const sites: Array<Record<string, unknown>> = await db.find('_system_tenants', {});
    if (sites.length) {
      const scopes = new Map(sites.map((row) => TenantRecord.from(row)).map((site) => [site.id, AccountScope.forSite(site.id, site.circleId)]));
      const store = new AccountScopeStore(db);
      // Emails were unique across the platform until now, so no move can clash.
      await store.apply(AccountScopePlan.for(await store.accounts(), scopes).moves);
    }
    // MySQL and SQLite hold one site, where every account is the console's and the old rule is the same rule.
    if (db.dialect !== 'postgres') return;
    for (const statement of AccountScopeSql.statements()) await db.execute(Sql.raw(statement));
  }
}
