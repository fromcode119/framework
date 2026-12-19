import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * `_system_plugin_key_counters` — counters a plugin keeps on an external key it claims, not on the site
 * that holds it (`PluginPlatformKeyCounters`). When the key moves to another site or workspace, its counts
 * go with it, so whatever a plugin allows per key cannot be renewed by connecting the key again elsewhere.
 *
 * One row per (plugin, key, counter name). `_system_*`, so unscoped (`TenantScopedTables`): only framework
 * code reads it, on the raw connection, and only for the site that holds the key at that moment.
 */
export class PluginKeyCountersMigration extends BaseMigration {
  readonly version = 95;
  readonly name = 'Plugin key counters';
  /** A new table: the running release never reads it. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_plugin_key_counters (
        plugin_slug ${type.key} NOT NULL,
        claim_key ${type.key} NOT NULL,
        name ${type.key} NOT NULL,
        value ${type.shortText} NOT NULL,
        updated_at ${type.timestamp} DEFAULT ${type.now},
        PRIMARY KEY (plugin_slug, claim_key, name)
      )`,
    ));
  }
}
