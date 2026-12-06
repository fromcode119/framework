import { BaseMigration, IDatabaseManager } from '@fromcode119/database';
import { ColumnGuard } from '@core/database/helpers/column-guard';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * Gives `media_folders` its `tenant_id` on every deployment, not only on one that already has sites.
 *
 * The schema declares the column, so every read of the table names it. Until now nothing created it
 * on a deployment with no sites: migration 019 adds it to `media` but left `media_folders` to the
 * boot-time isolation sweep, and the sweep adds columns only once a site exists. A fresh installation
 * therefore answered every folder listing with `column "tenant_id" does not exist`, and the console's
 * Media page could not open until the first site was created.
 *
 * On PostgreSQL the column is added exactly as the sweep adds it (owner taken from the bound site,
 * plus its index), so the sweep finds nothing left to do once a site exists. No policy is created here:
 * with no site bound a policy matches no row, and the sweep owns that decision on every boot.
 */
export class MediaFoldersTenantColumnMigration extends BaseMigration {
  readonly version = 84;
  readonly name = 'Media folders tenant column';
  /** One nullable column with a default; the running release does not depend on its absence. */
  readonly rollingSafe = true;

  async up(db: IDatabaseManager): Promise<void> {
    // No columns at all means no table: there is nothing to add a column to.
    if (!(await db.getColumns('media_folders')).length) return;
    if (db.supportsTenantIsolation()) {
      await db.tenantIsolation.addTenantColumn('media_folders');
      return;
    }
    await ColumnGuard.addIfMissing(db, 'media_folders', 'tenant_id', PortableColumnTypes.for(db.dialect).key);
  }
}
