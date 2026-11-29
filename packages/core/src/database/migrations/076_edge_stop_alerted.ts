import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * When the administrators were told about a stop (`alerted_at`), so the daily "scanners stopped" message
 * names each stop once and knows when it last went out, even after the api restarts.
 *
 * Every stop already on the table was announced by the hourly message it replaces, so those rows take
 * their own `stopped_at`: the first daily message after this release carries only new stops.
 */
export class EdgeStopAlertedMigration extends BaseMigration {
  readonly version = 76;
  readonly name = 'Stopped addresses: when they were announced';
  /** One nullable column the running release neither reads nor writes. */
  readonly rollingSafe = true;

  private static readonly TABLE = '_system_edge_stops';

  async up(db: IDatabaseManager): Promise<void> {
    const { TABLE } = EdgeStopAlertedMigration;
    const columns = (await db.getColumns(TABLE)).map((name) => name.toLowerCase());
    // No columns at all means no table: there is nothing to add a column to (migration 73 owns it).
    if (!columns.length || columns.includes('alerted_at')) return;
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(`ALTER TABLE ${TABLE} ADD COLUMN alerted_at ${type.timestamp}`));
    await db.execute(Sql.raw(`UPDATE ${TABLE} SET alerted_at = stopped_at`));
  }
}
