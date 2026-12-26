import { IDatabaseManager } from '@fromcode119/database';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { ISingleSiteLabel } from '@core/tenant/provisioning/interfaces/single-site-label.interface';
import { TenantSql } from '@core/tenant/provisioning/tenant-sql';
import { TenantTableDescriptor } from '@core/tenant/provisioning/tenant-table-descriptor';

/**
 * Records a plugin filed under a word of its own because the deployment had one site and
 * `context.tenants.current()` answered null.
 *
 * Once sites are on, the plugin asks for the site's id instead, matches nothing and starts an empty
 * record beside the real one: the data is intact and the screen says it is gone. That can only be seen
 * BEFORE the change, so adoption looks here first and asks.
 *
 * Deliberately narrow. A column counts only when it is named for a site, belongs to a plugin's table,
 * and every record with no owner holds the same one word for "the only site". It is still a reading of
 * someone else's data, so it is shown and never acted on unasked.
 */
export class SingleSiteLabels {
  private static readonly COLUMNS = ['scope', 'site', 'site_id', 'site_key', 'site_scope', 'tenant', 'tenant_key', 'tenant_scope'];
  private static readonly WORD = /^(single|only|default|main)([-_ ]?(site|tenant))?$|^(site|platform|standalone)$/i;

  constructor(private readonly db: IDatabaseManager) {}

  async find(tables: TenantTableDescriptor[]): Promise<ISingleSiteLabel[]> {
    const found: ISingleSiteLabel[] = [];
    for (const table of tables) {
      if (!table.pluginSlug || !table.hasTenantColumn) continue;
      for (const column of SingleSiteLabels.COLUMNS) {
        if (!TenantTableDescriptor.isCharacterType(table.columnTypes[column])) continue;
        const name = TenantSql.identifier(column);
        const values = await this.db.queryRaw(
          `SELECT ${name} AS "value", count(*)::int AS "rows" FROM ${TenantSql.identifier(table.name)} WHERE tenant_id IS NULL GROUP BY ${name} LIMIT 2`,
        );
        const value = CoercionUtils.toString(values[0]?.value);
        if (values.length !== 1 || !SingleSiteLabels.WORD.test(value)) continue;
        found.push({ plugin: table.pluginSlug, table: table.name, column, value, rows: CoercionUtils.toNumber(values[0].rows) });
      }
    }
    return found;
  }

  /** Run inside adoption's transaction, before the rows are given their owner. */
  async rename(labels: ISingleSiteLabel[], siteId: string): Promise<void> {
    for (const label of labels) {
      const column = TenantSql.identifier(label.column);
      await this.db.queryRaw(
        `UPDATE ${TenantSql.identifier(label.table)} SET ${column} = $1 WHERE ${column} = $2 AND tenant_id IS NULL`,
        [siteId, label.value],
      );
    }
  }

  /** The refusal that carries what was found, for a screen to show and ask about. */
  static undecided(labels: ISingleSiteLabel[], siteId: string): Error {
    const lines = labels.map((label) => `${label.plugin}: ${label.table}.${label.column} = "${label.value}" (${label.rows})`);
    const error = new Error(
      `Plugins keep these records under a name of their own, and would stop finding them once this deployment is the site "${siteId}". `
      + `Choose whether to rename them to "${siteId}" or keep them, by sending siteLabels "rename" or "keep". Nothing was changed.\n${lines.join('\n')}`,
    );
    return Object.assign(error, { statusCode: 409, siteLabels: { siteId, found: labels } });
  }
}
