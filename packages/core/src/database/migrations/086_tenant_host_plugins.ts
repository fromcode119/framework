import { DialectHelper } from '@core/database/helpers/dialect';
import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';

/**
 * The extension an api host answers at its root: `host_plugins`, host -> plugin slug, set on the site's
 * form beside its host roles ("Extension at this host's root").
 *
 * NULL on every existing row, which means no host is bound — every api host serves the api at its root
 * exactly as before.
 */
export class TenantHostPluginsMigration extends BaseMigration {
  readonly version = 86;
  readonly name = 'Tenant host plugins';
  /** One nullable column the running release neither reads nor writes. */
  readonly rollingSafe = true;

  private static readonly TABLE = '_system_tenants';
  private static readonly COLUMN = 'host_plugins';

  async up(db: IDatabaseManager): Promise<void> {
    const { TABLE, COLUMN } = TenantHostPluginsMigration;
    const columns = (await db.getColumns(TABLE)).map((name) => name.toLowerCase());
    // No columns at all means no table: there is nothing to add a column to (migration 39 owns it).
    if (!columns.length || columns.includes(COLUMN)) return;

    await DialectHelper.executeForDialect(db.dialect, {
      postgres: async () => { await db.execute(Sql.raw(`ALTER TABLE ${TABLE} ADD COLUMN IF NOT EXISTS "${COLUMN}" JSONB`)); },
      sqlite: async () => { await db.execute(Sql.raw(`ALTER TABLE ${TABLE} ADD COLUMN "${COLUMN}" TEXT`)); },
      mysql: async () => { await db.execute(Sql.raw(`ALTER TABLE ${TABLE} ADD COLUMN \`${COLUMN}\` JSON NULL`)); },
    });
  }
}
