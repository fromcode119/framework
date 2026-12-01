import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * Circle administrators, and a record of what each one was given on each site — so taking the role
 * away returns the account to what it had there before.
 */
export class CircleAdminsMigration extends BaseMigration {
  readonly version = 82;
  readonly name = 'Circle administrators';
  /** Two new tables the running release neither reads nor writes. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_circle_admins (
        id ${type.autoId},
        circle_id ${type.key} NOT NULL,
        user_id ${type.key} NOT NULL
      )`,
    ));
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_circle_admin_grants (
        id ${type.autoId},
        circle_id ${type.key} NOT NULL,
        user_id ${type.key} NOT NULL,
        site_id ${type.key} NOT NULL,
        was_member ${type.shortText} NOT NULL,
        was_admin ${type.shortText} NOT NULL
      )`,
    ));
  }
}
