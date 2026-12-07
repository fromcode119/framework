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
 * and a row being moved belongs to neither site during the update, so each table is written through
 * `tenantIsolation.writeAcrossSites` inside that transaction — no other connection ever sees it lifted.
 *
 * Besides `tenant_id`, the id is kept by: `owner_tenant_id` (a site's own themes and plugins), the
 * circle tables (`site_id`, `sign_in_site_id`), a source's `publish_to_site`, and the seller recorded on
 * every workspace the site sold. Keys pointing at `_system_tenants` follow by `ON UPDATE CASCADE`
 * (migration 085). The site's directories (`<root>/tenants/<id>` under uploads, private files, themes,
 * plugins and plugin data) are renamed first and renamed back if the database refuses.
 *
 * Every session signed in to the site is revoked: its token names the old id, and a token must never
 * outlive the site it was issued for — least of all once another site may take that id.
 */
export class TenantIdRenamer {
  private readonly logger = new Logger({ namespace: 'tenant-id-renamer' });

  /** Columns holding a site id in any table. */
  private static readonly ANY_TABLE_COLUMNS = ['tenant_id', 'owner_tenant_id'];
  /** Columns holding a site id only in the platform's own tables; a plugin column of that name means something else. */
  private static readonly SYSTEM_TABLE_COLUMNS = ['site_id', 'sign_in_site_id', 'publish_to_site'];

  constructor(private readonly db: IDatabaseManager, private readonly uploadsDir: string) {}

  async rename(oldId: string, newId: string): Promise<{ rows: Record<string, number>; directories: string[]; sales: number; sessions: number }> {
    if (!this.db.supportsTenantIsolation()) throw new Error('Changing a site id needs a database with site isolation.');
    const moved = this.moveDirectories(oldId, newId);
    try {
      const outcome = await this.moveRows(oldId, newId);
      this.logger.warn(`Site "${oldId}" is now "${newId}": ${Object.values(outcome.rows).reduce((a, b) => a + b, 0)} rows, ${outcome.sales} sold workspaces, ${outcome.sessions} sessions revoked, ${moved.length} directories.`);
      return { ...outcome, directories: moved.map((pair) => pair.to) };
    } catch (error) {
      for (const pair of [...moved].reverse()) fs.renameSync(pair.to, pair.from);
      throw error;
    }
  }

  private async moveRows(oldId: string, newId: string): Promise<{ rows: Record<string, number>; sales: number; sessions: number }> {
    const rows: Record<string, number> = {};
    let sales = 0;
    let sessions = 0;
    await this.db.withPlatformAdmin(async () => {
      await this.db.queryRaw('BEGIN');
      try {
        if (this.db.supportsRowProtection()) await this.db.rowProtection.allowWithinTransaction();
        sessions = await this.across(SystemConstants.TABLE.SESSIONS, () => this.count(
          `UPDATE ${TenantSql.identifier(SystemConstants.TABLE.SESSIONS)} SET is_revoked = true, updated_at = now() `
          + `WHERE tenant_id = $1 AND is_revoked = false`, [oldId],
        ));
        // The registry row first: every key pointing at it follows by cascade.
        const registry = await this.across(SystemConstants.TABLE.TENANTS, () => this.count(
          `UPDATE ${TenantSql.identifier(SystemConstants.TABLE.TENANTS)} SET id = $2 WHERE id = $1`, [oldId, newId],
        ));
        if (!registry) throw new Error(`There is no site "${oldId}".`);
        for (const { table, column } of await this.referencingColumns()) {
          const count = await this.across(table, () => this.count(
            `UPDATE ${TenantSql.identifier(table)} SET ${TenantSql.identifier(column)} = $2 WHERE ${TenantSql.identifier(column)} = $1`,
            [oldId, newId],
          ));
          if (count) rows[`${table}.${column}`] = count;
        }
        sales = await this.across(SystemConstants.TABLE.META, () => this.moveSales(oldId, newId));
        await this.db.queryRaw('COMMIT');
      } catch (error) {
        await this.db.queryRaw('ROLLBACK').catch(() => undefined);
        throw error;
      }
    });
    return { rows, sales, sessions };
  }

  private across<T>(table: string, write: () => Promise<T>): Promise<T> {
    return this.db.tenantIsolation.writeAcrossSites(table, write);
  }

  /** Runs an UPDATE and answers how many rows it changed — `queryRaw` hands back rows, not a count. */
  private async count(update: string, params: unknown[]): Promise<number> {
    const found = await this.db.queryRaw(`WITH changed AS (${update} RETURNING 1) SELECT count(*)::int AS count FROM changed`, params);
    return Number(found[0]?.count ?? 0);
  }

  /** The seller recorded on each workspace the site sold. */
  private async moveSales(oldId: string, newId: string): Promise<number> {
    const meta = TenantSql.identifier(SystemConstants.TABLE.META);
    const found = await this.db.queryRaw(`SELECT tenant_id, value FROM ${meta} WHERE key = $1`, [WorkspaceSale.SALE_KEY]);
    let moved = 0;
    for (const row of found) {
      let value: Record<string, unknown> | null = null;
      try { value = JSON.parse(String(row.value)); } catch { value = null; }
      if (!value || value.sellerSiteId !== oldId) continue;
      await this.db.queryRaw(
        `UPDATE ${meta} SET value = $3 WHERE key = $1 AND tenant_id = $2`,
        [WorkspaceSale.SALE_KEY, row.tenant_id, JSON.stringify({ ...value, sellerSiteId: newId })],
      );
      moved += 1;
    }
    return moved;
  }

  private async referencingColumns(): Promise<Array<{ table: string; column: string }>> {
    const found = await this.db.tenantIsolation.columnsNamed([...TenantIdRenamer.ANY_TABLE_COLUMNS, ...TenantIdRenamer.SYSTEM_TABLE_COLUMNS]);
    return found.filter((entry) => entry.table !== SystemConstants.TABLE.TENANTS
      && (TenantIdRenamer.ANY_TABLE_COLUMNS.includes(entry.column) || entry.table.startsWith('_system_')));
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
