import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * Circles of sites: the sites of one circle share one account and one sign-in.
 *
 * `_system_tenants.circle_id` is NULL on every existing row, which means the site is on its own —
 * exactly as before circles existed.
 */
export class SiteCirclesMigration extends BaseMigration {
  readonly version = 79;
  readonly name = 'Site circles';
  /** A new table and one nullable column the running release neither reads nor writes. */
  readonly rollingSafe = true;

  private static readonly TENANTS = '_system_tenants';

  async up(db: IDatabaseManager): Promise<void> {
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_site_circles (
        id ${type.key} PRIMARY KEY,
        name ${type.shortText} NOT NULL,
        created_at ${type.timestamp} DEFAULT ${type.now},
        updated_at ${type.timestamp} DEFAULT ${type.now}
      )`,
    ));
    const columns = (await db.getColumns(SiteCirclesMigration.TENANTS)).map((name) => name.toLowerCase());
    // No columns at all means no table: there is nothing to add a column to.
    if (!columns.length || columns.includes('circle_id')) return;
    await db.execute(Sql.raw(`ALTER TABLE ${SiteCirclesMigration.TENANTS} ADD COLUMN circle_id ${type.key}`));
  }
}
