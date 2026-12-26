import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * The session another one was opened from: a person goes from the selling site into their console in one
 * step, and signing out of the console ends both. NULL for a session that was signed into directly.
 */
export class SessionOpenedByMigration extends BaseMigration {
  readonly version = 97;
  readonly name = 'Session opened by';
  /** One nullable column the running release neither reads nor writes. */
  readonly rollingSafe = true;

  private static readonly TABLE = '_system_sessions';

  async up(db: IDatabaseManager): Promise<void> {
    const { TABLE } = SessionOpenedByMigration;
    const columns = (await db.getColumns(TABLE)).map((name) => name.toLowerCase());
    if (!columns.length || columns.includes('opened_by')) return;
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(`ALTER TABLE ${TABLE} ADD COLUMN opened_by ${type.shortText}`));
  }
}
