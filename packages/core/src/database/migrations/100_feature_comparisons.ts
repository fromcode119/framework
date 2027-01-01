import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * The comparisons a site runs between its pages with and without a feature, and who has been counted in each.
 *
 * Neither table has a `tenant_id` here: both are listed in `TenantScopedTables`, and the isolation sweep of every
 * boot adds it. A person is a one-way mark that means nothing outside its comparison, and the marks are deleted
 * when it ends; `result` keeps only the totals, as JSON text.
 */
export class FeatureComparisonsMigration extends BaseMigration {
  readonly version = 100;
  readonly name = 'Feature comparisons';
  /** New tables the running release never reads. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_feature_comparisons (
        id ${type.autoId},
        comparison_id ${type.key} NOT NULL UNIQUE,
        feature_id ${type.key} NOT NULL,
        goal ${type.longTextNullable},
        goal_name ${type.longTextNullable},
        needed ${type.longTextNullable},
        result ${type.longTextNullable},
        started_at ${type.timestamp} DEFAULT ${type.now},
        ended_at ${type.timestamp}
      )`,
    ));
    await db.execute(Sql.raw(
      `CREATE TABLE IF NOT EXISTS _system_feature_comparison_people (
        id ${type.autoId},
        comparison_id ${type.key} NOT NULL,
        person ${type.key} NOT NULL,
        side ${type.key} NOT NULL,
        reached ${type.key} NOT NULL,
        seen_at ${type.timestamp} DEFAULT ${type.now},
        UNIQUE (comparison_id, person)
      )`,
    ));
  }
}
