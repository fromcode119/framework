
import { Logger } from '@core/logging';
import { TenantBespokePolicies } from '@core/database/tenant-bespoke-policies';
import { TenantScopedTables } from '@core/database/tenant-scoped-tables';

/**
 * Gives every tenant-scoped table its `tenant_id` column, BEFORE a deployment is adopted.
 *
 * Adoption stamps each row with the new tenant's id, and it can only stamp a table that has the
 * column. On a deployment whose tables predate tenancy none of them do: `applyTenantIsolation`
 * returns early while tenant mode is off, so the column arrives on the NEXT boot — after adoption
 * has already run and finished. The rows it could not stamp then keep a NULL owner, which
 * row-level security reads as belonging to nobody, and the boot sweep says so and moves on.
 *
 * Measured on a real adoption before this existed: 20 rows across 8 tables — a site's pages, its
 * form, its shipping zones and methods, its referral programs and tiers — all invisible to every tenant
 * the moment isolation came on, while the deployment reported a successful adoption.
 *
 * Only the COLUMN and its index, never the policy. A column that is nullable and defaults to NULL
 * outside a tenant changes nothing on a deployment that has no tenants yet; enabling row-level
 * security there would hide every row, which is the documented reason the sweep refuses to.
 */
export class TenantColumnPreparer {
  private readonly logger = new Logger({ namespace: 'tenant-adoption' });

  constructor(private readonly db: any) {}

  /**
   * Adds the column to every scoped table that lacks it, and answers how many were changed.
   *
   * `system` is the set of table names the caller knows to be framework collections marked
   * `system: true` — the same signal `TenantScopedTables` uses to leave platform configuration
   * alone. A table it refuses to scope is left untouched here too, so the two cannot disagree.
   *
   * The framework's JOURNALS are prepared as well, though their policy is a bespoke one: what a
   * single-site deployment logged and mailed is that site's, and a journal row adoption cannot stamp
   * stays with the platform for good. Measured on a real adoption: every email the shop had ever sent
   * — the email log had no column yet — was left in the platform scope, out of the shop's own console.
   */
  async ensureColumns(systemTables: Set<string> = new Set()): Promise<number> {
    const tables: string[] = await this.db.getTables();
    const journals = new Set(TenantBespokePolicies.journalTables());
    let prepared = 0;

    for (const table of tables ?? []) {
      const name = String(table ?? '');
      if (!TenantScopedTables.isTenantScoped(name, { system: systemTables.has(name.toLowerCase()) }) && !journals.has(name)) continue;

      await this.db.tenantIsolation.addTenantColumn(name);
      prepared += 1;
    }

    this.logger.debug(`Prepared ${prepared} table(s) with a tenant column before adoption.`);
    return prepared;
  }
}
