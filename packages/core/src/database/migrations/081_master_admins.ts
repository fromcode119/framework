import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { ColumnGuard } from '@core/database/helpers/column-guard';
import { MasterAdminSql } from '@core/tenant/accounts/master-admin-sql';

/**
 * More than one platform administrator. The owner seat stays single, and moves to its own column;
 * `is_platform_admin` now says who administers the whole platform.
 *
 * NOT rolling safe: the running release reads the first platform administrator it finds as the owner.
 */
export class MasterAdminsMigration extends BaseMigration {
  readonly version = 81;
  readonly name = 'Master administrators';

  async up(db: IDatabaseManager): Promise<void> {
    const columns = (await db.getColumns('users')).map((name) => name.toLowerCase());
    if (!columns.length) return;
    if (!columns.includes('is_platform_owner')) {
      await ColumnGuard.addIfMissing(db, 'users', 'is_platform_owner', 'BOOLEAN NOT NULL DEFAULT FALSE');
      for (const owner of await db.find('users', { where: { is_platform_admin: true }, limit: 1 })) {
        await db.update('users', { id: owner.id }, { is_platform_owner: true });
      }
    }
    for (const statement of MasterAdminSql.statements(db.dialect)) await db.execute(Sql.raw(statement));
  }
}
