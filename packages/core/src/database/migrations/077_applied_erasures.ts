import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * Which erasures this database has had, one row per erasure and dataset.
 *
 * The list of erasures itself is a file outside the database. A backup restored from before an erasure
 * has the person's data and NOT the row here, so the erasure is run again.
 */
export class AppliedErasuresMigration extends BaseMigration {
  readonly version = 77;
  readonly name = 'Applied erasures';
  /** Only a new table and its index: the running release never reads it. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_applied_erasures (
        id ${type.autoId},
        erasure_id ${type.key} NOT NULL,
        dataset ${type.shortText} NOT NULL,
        created_at ${type.timestamp} DEFAULT ${type.now}
      )`,
    ));
    await db.execute(Sql.raw('CREATE INDEX IF NOT EXISTS idx_applied_erasures_erasure ON _system_applied_erasures (erasure_id)'));
  }
}
