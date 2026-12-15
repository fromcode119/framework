import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * What the email log needs to send an essential email again by itself after a temporary failure: the
 * sender it went out as, how many times it was tried, and when it is due next.
 */
export class EmailRetryMigration extends BaseMigration {
  readonly version = 91;
  readonly name = 'Email retry';
  /** Nullable columns and an index the running release neither reads nor writes. */
  readonly rollingSafe = true;

  private static readonly TABLE = '_system_email_log';

  async up(db: IDatabaseManager): Promise<void> {
    const { TABLE } = EmailRetryMigration;
    const existing = (await db.getColumns(TABLE)).map((name) => name.toLowerCase());
    if (!existing.length) return;
    const type = PortableColumnTypes.for(db.dialect);
    const columns: Array<[string, string]> = [['from_address', type.shortText], ['attempts', 'INTEGER'], ['retry_at', type.timestamp]];
    for (const [name, definition] of columns) {
      // MySQL gives a bare TIMESTAMP an implicit default; NULL states that the column starts empty.
      if (!existing.includes(name)) await db.execute(Sql.raw(`ALTER TABLE ${TABLE} ADD COLUMN ${name} ${definition} NULL`));
    }
    if (!existing.includes('retry_at')) await db.execute(Sql.raw(`CREATE INDEX idx_email_log_retry ON ${TABLE} (retry_at)`));
  }
}
