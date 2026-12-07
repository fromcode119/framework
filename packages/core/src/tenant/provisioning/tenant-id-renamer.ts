import fs from 'fs';
import path from 'path';
import { IDatabaseManager } from '@fromcode119/database';
import { SystemConstants } from '@core/constants/system.constants';
import { ProjectPaths } from '@core/config/paths';
import { Logger } from '@core/logging';
import { TenantSql } from '@core/tenant/provisioning/tenant-sql';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * Gives a site a new id: every row, key and directory that carries the old one moves to the new one.
 *
 * The id is the site's primary key and the value of `tenant_id` in every tenant table, so nothing else
 * can change it. All rows move in ONE transaction on the owner connection, so a failure leaves the site
 * exactly as it was. Row-level security compares each row with the site the connection is bound to,
 * and a row being moved belongs to neither site during the update, so each table's FORCE is lifted for
 * the statement and restored inside the same transaction — no other connection ever sees it lifted.
 *
 * Besides `tenant_id`, the id is kept by: `owner_tenant_id` (a site's own themes and plugins), the
 * circle tables (`site_id`, `sign_in_site_id`), a source's `publish_to_site`, and the seller recorded on
 * every workspace the site sold. Keys pointing at `_system_tenants` follow by `ON UPDATE CASCADE`
 * (migration 085). The site's directories (`<root>/tenants/<id>` under uploads, private files, themes,
 * plugins and plugin data) are renamed first and renamed back if the database refuses.
 */
export class TenantIdRenamer {
  private readonly logger = new Logger({ namespace: 'tenant-id-renamer' });
  private bypassesRowSecurity: boolean | undefined;

  /** Columns holding a site id in any table. */
  private static readonly ANY_TABLE_COLUMNS = ['tenant_id', 'owner_tenant_id'];
  /** Columns holding a site id only in the platform's own tables; a plugin column of that name means something else. */
  private static readonly SYSTEM_TABLE_COLUMNS = ['site_id', 'sign_in_site_id', 'publish_to_site'];

  constructor(private readonly db: IDatabaseManager, private readonly uploadsDir: string) {}

  async rename(oldId: string, newId: string): Promise<{ rows: Record<string, number>; directories: string[]; sales: number }> {
    if (this.db.dialect !== 'postgres') throw new Error('Changing a site id needs PostgreSQL.');
    const moved = this.moveDirectories(oldId, newId);
    try {
      const outcome = await this.moveRows(oldId, newId);
      this.logger.warn(`Site "${oldId}" is now "${newId}": ${Object.values(outcome.rows).reduce((a, b) => a + b, 0)} rows, ${outcome.sales} sold workspaces, ${moved.length} directories.`);
      return { ...outcome, directories: moved.map((pair) => pair.to) };
    } catch (error) {
      for (const pair of [...moved].reverse()) fs.renameSync(pair.to, pair.from);
      throw error;
    }
  }

  private async moveRows(oldId: string, newId: string): Promise<{ rows: Record<string, number>; sales: number }> {
    const rows: Record<string, number> = {};
    let sales = 0;
    await this.db.withPlatformAdmin(async () => {
      await this.db.queryRaw('BEGIN');
      try {
        if (this.db.supportsRowProtection()) await this.db.rowProtection.allowWithinTransaction();
        // The registry row first: every key pointing at it follows by cascade.
        const registryForced = await this.isForced(SystemConstants.TABLE.TENANTS);
        if (registryForced) await this.db.queryRaw(`ALTER TABLE ${TenantSql.identifier(SystemConstants.TABLE.TENANTS)} NO FORCE ROW LEVEL SECURITY`);
        const registry = await this.db.queryRaw(
          `UPDATE ${TenantSql.identifier(SystemConstants.TABLE.TENANTS)} SET id = $2 WHERE id = $1 RETURNING id`, [oldId, newId],
        );
        if (!registry.length) throw new Error(`There is no site "${oldId}".`);
        if (registryForced) await this.db.queryRaw(`ALTER TABLE ${TenantSql.identifier(SystemConstants.TABLE.TENANTS)} FORCE ROW LEVEL SECURITY`);
        for (const { table, column } of await this.referencingColumns()) {
          const forced = await this.isForced(table);
          if (forced) await this.db.queryRaw(`ALTER TABLE ${TenantSql.identifier(table)} NO FORCE ROW LEVEL SECURITY`);
          const updated = await this.db.queryRaw(
            `WITH moved AS (UPDATE ${TenantSql.identifier(table)} SET ${TenantSql.identifier(column)} = $2 `
            + `WHERE ${TenantSql.identifier(column)} = $1 RETURNING 1) SELECT count(*)::int AS count FROM moved`,
            [oldId, newId],
          );
          if (forced) await this.db.queryRaw(`ALTER TABLE ${TenantSql.identifier(table)} FORCE ROW LEVEL SECURITY`);
          const count = Number(updated[0]?.count ?? 0);
          if (count) rows[`${table}.${column}`] = count;
        }
        sales = await this.moveSales(oldId, newId);
        await this.db.queryRaw('COMMIT');
      } catch (error) {
        await this.db.queryRaw('ROLLBACK').catch(() => undefined);
        throw error;
      }
    });
    return { rows, sales };
  }

  /** The seller recorded on each workspace the site sold. Its FORCE is already restored; lifted again here. */
  private async moveSales(oldId: string, newId: string): Promise<number> {
    const meta = SystemConstants.TABLE.META;
    const forced = await this.isForced(meta);
    if (forced) await this.db.queryRaw(`ALTER TABLE ${TenantSql.identifier(meta)} NO FORCE ROW LEVEL SECURITY`);
    const found = await this.db.queryRaw(
      `SELECT tenant_id, value FROM ${TenantSql.identifier(meta)} WHERE key = $1`, [WorkspaceSale.SALE_KEY],
    );
    let moved = 0;
    for (const row of found) {
      let value: Record<string, unknown> | null = null;
      try { value = JSON.parse(String(row.value)); } catch { value = null; }
      if (!value || value.sellerSiteId !== oldId) continue;
      await this.db.queryRaw(
        `UPDATE ${TenantSql.identifier(meta)} SET value = $3 WHERE key = $1 AND tenant_id = $2`,
        [WorkspaceSale.SALE_KEY, row.tenant_id, JSON.stringify({ ...value, sellerSiteId: newId })],
      );
      moved += 1;
    }
    if (forced) await this.db.queryRaw(`ALTER TABLE ${TenantSql.identifier(meta)} FORCE ROW LEVEL SECURITY`);
    return moved;
  }

  private async referencingColumns(): Promise<Array<{ table: string; column: string }>> {
    const columns = [...TenantIdRenamer.ANY_TABLE_COLUMNS, ...TenantIdRenamer.SYSTEM_TABLE_COLUMNS];
    const found = await this.db.queryRaw(
      `SELECT c.table_name AS table, c.column_name AS column
         FROM information_schema.columns c
         JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.table_schema = current_schema() AND t.table_type = 'BASE TABLE'
          AND c.column_name = ANY($1) AND c.table_name <> $2
        ORDER BY c.table_name, c.column_name`,
      [columns, SystemConstants.TABLE.TENANTS],
    );
    return found
      .map((row: any) => ({ table: String(row.table), column: String(row.column) }))
      .filter((entry: { table: string; column: string }) =>
        TenantIdRenamer.ANY_TABLE_COLUMNS.includes(entry.column) || entry.table.startsWith('_system_'));
  }

  /** FORCE matters only to a role that does not bypass row-level security anyway. */
  private async isForced(table: string): Promise<boolean> {
    if (this.bypassesRowSecurity === undefined) {
      const role = await this.db.queryRaw(`SELECT (rolsuper OR rolbypassrls) AS bypass FROM pg_roles WHERE rolname = current_user`);
      this.bypassesRowSecurity = Boolean(role[0]?.bypass);
    }
    if (this.bypassesRowSecurity) return false;
    const found = await this.db.queryRaw(
      `SELECT relforcerowsecurity AS forced FROM pg_class WHERE oid = to_regclass($1)`, [TenantSql.identifier(table)],
    );
    return Boolean(found[0]?.forced);
  }

  /** `<root>/tenants/<old>` → `<root>/tenants/<new>` under every root a site keeps files in. Refuses to overwrite. */
  private moveDirectories(oldId: string, newId: string): Array<{ from: string; to: string }> {
    const roots = [
      this.uploadsDir,
      ProjectPaths.getPrivateUploadsDir(),
      ProjectPaths.getThemesDir(),
      ProjectPaths.getPluginsDir(),
      ProjectPaths.getPluginDataRoot(),
    ];
    const pairs = [...new Set(roots.map((root) => path.resolve(root)))]
      .map((root) => ({ from: path.join(ProjectPaths.tenantArtifactsRoot(root), oldId), to: path.join(ProjectPaths.tenantArtifactsRoot(root), newId) }))
      .filter((pair) => fs.existsSync(pair.from));
    const taken = pairs.find((pair) => fs.existsSync(pair.to));
    if (taken) throw new Error(`Cannot move the site's files: "${taken.to}" already exists.`);
    const moved: Array<{ from: string; to: string }> = [];
    try {
      for (const pair of pairs) {
        fs.renameSync(pair.from, pair.to);
        moved.push(pair);
      }
    } catch (error) {
      for (const pair of [...moved].reverse()) fs.renameSync(pair.to, pair.from);
      throw error;
    }
    return moved;
  }
}
