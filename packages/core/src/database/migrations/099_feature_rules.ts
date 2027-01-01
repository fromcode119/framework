import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * Who sees each feature on a site, where the site chose.
 *
 * The table has no `tenant_id` here on purpose: it is listed in `TenantScopedTables`, and the isolation sweep of
 * every boot adds the column and its policy and makes the UNIQUE one per site. `audience`, `previous`, `people`
 * and `name` hold JSON as text, which reads the same on every database.
 */
export class FeatureRulesMigration extends BaseMigration {
  readonly version = 99;
  readonly name = 'Feature rules';
  /** A new table the running release never reads. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_feature_rules (
        id ${type.autoId},
        feature_id ${type.key} NOT NULL UNIQUE,
        audience ${type.longTextNullable},
        previous ${type.longTextNullable},
        people ${type.longTextNullable},
        name ${type.longTextNullable},
        owner_name ${type.longTextNullable},
        created_at ${type.timestamp} DEFAULT ${type.now},
        updated_at ${type.timestamp} DEFAULT ${type.now}
      )`,
    ));
  }
}
