import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { ColumnGuard } from '@core/database/helpers/column-guard';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * One sign-in for the sites of a circle: the circle's three sign-in settings, the shared sign-in that
 * the circle's site sessions hang from, and the one-time codes that carry it from host to host.
 */
export class CircleSignInMigration extends BaseMigration {
  readonly version = 83;
  readonly name = 'Circle sign-in';
  /** New tables and columns with defaults; the running release neither reads nor writes them. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_circle_sessions (
        id ${type.key} PRIMARY KEY,
        circle_id ${type.key} NOT NULL,
        user_id ${type.key} NOT NULL,
        token_hash ${type.key} NOT NULL,
        expires_at ${type.timestamp},
        created_at ${type.timestamp} DEFAULT ${type.now}
      )`,
    ));
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_circle_handoffs (
        id ${type.key} PRIMARY KEY,
        code_hash ${type.key} NOT NULL,
        nonce_hash ${type.key} NOT NULL,
        site_id ${type.key} NOT NULL,
        user_id ${type.key} NOT NULL,
        circle_session_id ${type.key},
        source_token_id ${type.key},
        state ${type.shortText} NOT NULL,
        expires_at ${type.timestamp}
      )`,
    ));
    await ColumnGuard.addIfMissing(db, '_system_site_circles', 'sign_in_page', type.shortText);
    await ColumnGuard.addIfMissing(db, '_system_site_circles', 'sign_in_site_id', type.key);
    await ColumnGuard.addIfMissing(db, '_system_site_circles', 'recognition', type.shortText);
    // No columns at all means no table: there is nothing to add a column to.
    if ((await db.getColumns('_system_sessions')).length) await ColumnGuard.addIfMissing(db, '_system_sessions', 'circle_session_id', type.key);
  }
}
