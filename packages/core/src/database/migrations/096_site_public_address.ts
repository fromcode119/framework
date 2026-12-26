import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';
import { PortableColumnTypes } from '@core/database/helpers/portable-column-types';

/**
 * A site's public address when it is shown under a path of another site (`example.com/de`), set on the
 * site's form. The site keeps a host of its own, which is how the platform tells it apart.
 *
 * NULL on every existing row, which means "shown on its own host", exactly as before.
 */
export class SitePublicAddressMigration extends BaseMigration {
  readonly version = 96;
  readonly name = 'Site public address';
  /** One nullable column the running release neither reads nor writes. */
  readonly rollingSafe = true;

  private static readonly TABLE = '_system_tenants';

  async up(db: IDatabaseManager): Promise<void> {
    const { TABLE } = SitePublicAddressMigration;
    const columns = (await db.getColumns(TABLE)).map((name) => name.toLowerCase());
    if (!columns.length || columns.includes('public_address')) return;
    const type = PortableColumnTypes.for(db.dialect);
    await db.execute(Sql.raw(`ALTER TABLE ${TABLE} ADD COLUMN public_address ${type.shortText}`));
  }
}
