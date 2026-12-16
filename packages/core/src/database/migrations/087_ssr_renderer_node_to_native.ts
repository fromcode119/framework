import { DialectHelper } from '@core/database/helpers/dialect';
import { SystemConstants } from '@core/constants/system.constants';
import { BaseMigration, IDatabaseManager, Sql } from '@fromcode119/database';

/**
 * Sites that hold `ssr_renderer` = node move to native, once.
 *
 * Until the default became native, the setting's seed wrote `node` into every site, so a stored `node` is
 * the old default and not a choice anyone made. Rows with any other value (native, compare) are untouched.
 * The operator can choose Node again in Settings -> General -> Server rendering; this runs once and does not
 * set it back.
 */
export class SsrRendererNodeToNativeMigration extends BaseMigration {
  readonly version = 87;
  readonly name = 'Server renderer: stored node becomes native';
  /** Native is a value the previous release already reads. */
  readonly rollingSafe = true;

  private static readonly TABLE = '_system_meta';

  async up(db: IDatabaseManager): Promise<void> {
    const { TABLE } = SsrRendererNodeToNativeMigration;
    const columns = (await db.getColumns(TABLE)).map((name) => name.toLowerCase());
    // No table means no setting was ever stored.
    if (!columns.length) return;

    const key = SystemConstants.META_KEY.SSR_RENDERER;
    const from = SystemConstants.SSR_RENDERER_NODE;
    const to = SystemConstants.SSR_RENDERER_NATIVE;
    await DialectHelper.executeForDialect(db.dialect, {
      postgres: async () => { await db.execute(Sql.query`UPDATE "_system_meta" SET "value" = ${to} WHERE "key" = ${key} AND "value" = ${from}`); },
      sqlite: async () => { await db.execute(Sql.query`UPDATE "_system_meta" SET "value" = ${to} WHERE "key" = ${key} AND "value" = ${from}`); },
      mysql: async () => { await db.execute(Sql.query`UPDATE \`_system_meta\` SET \`value\` = ${to} WHERE \`key\` = ${key} AND \`value\` = ${from}`); },
    });
  }
}
