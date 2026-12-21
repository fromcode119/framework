import { describe, expect, it, vi } from 'vitest';
import { TenantColumnPreparer } from '@core/tenant/provisioning/tenant-column-preparer';

/**
 * The columns adoption needs BEFORE it stamps anything.
 *
 * Adoption can only stamp a table that has a `tenant_id` column, and on a deployment whose tables
 * predate tenancy none of them do — the column arrives on the next boot, after adoption has run.
 * Measured on a real adoption: 20 rows across 8 tables left with no owner, hidden from every tenant
 * the moment isolation came on, while the adoption reported success.
 */
describe('TenantColumnPreparer — giving scoped tables their column before adoption', () => {
  // The preparer asks the DRIVER for the column now, so the fake is the capability, not a SQL sink.
  // What that column statement actually says is the dialect's own test
  // (dialects/postgres/tests/tenant-isolation-sql.test.ts), where the SQL lives.
  const dbWith = (tables: string[]) => {
    const prepared: string[] = [];
    const addTenantColumn = vi.fn(async (table: string) => { prepared.push(table); });
    return {
      prepared,
      addTenantColumn,
      db: {
        getTables: async () => tables,
        tenantIsolation: { addTenantColumn },
      },
    };
  };

  it('prepares a plugin content table', async () => {
    const { db } = dbWith(['fcp_orbit_pages']);

    expect(await new TenantColumnPreparer(db).ensureColumns()).toBe(1);
    expect(db.tenantIsolation.addTenantColumn).toHaveBeenCalledWith('fcp_orbit_pages');
  });

  it('prepares the framework tables that hold a tenant\'s own content', async () => {
    const { db } = dbWith(['people', '_system_redirects', 'media_folders']);

    expect(await new TenantColumnPreparer(db).ensureColumns()).toBe(3);
  });

  it('leaves platform configuration alone — the same rule the sweep applies', async () => {
    const { db } = dbWith(['users', '_system_tenants', '_system_meta']);

    expect(await new TenantColumnPreparer(db).ensureColumns()).toBe(0);
    expect(db.tenantIsolation.addTenantColumn).not.toHaveBeenCalled();
  });

  it('prepares the framework journals too, so what the deployment logged and mailed becomes its own', async () => {
    const { db, prepared } = dbWith(['_system_email_log', '_system_notifications', '_system_sessions', '_system_email_suppressions']);

    expect(await new TenantColumnPreparer(db).ensureColumns()).toBe(2);
    // Sessions are read before any site is bound, and an unowned suppression must keep applying on
    // every site, so neither is a journal and neither is prepared.
    expect(prepared).toEqual(['_system_email_log', '_system_notifications']);
  });

  it('honours a collection declared system, whatever its table is called', async () => {
    const { db } = dbWith(['settings']);

    expect(await new TenantColumnPreparer(db).ensureColumns(new Set(['settings']))).toBe(0);
  });

  it('asks for the COLUMN only — never for enforcement', async () => {
    const { db, prepared } = dbWith(['fcp_orbit_pages', 'fcp_orbit_posts']);

    await new TenantColumnPreparer(db).ensureColumns();

    // One call per scoped table, and `addTenantColumn` is the half that does NOT enable row-level
    // security. Enforcing here would hide every row on a deployment that has no tenants yet — the
    // documented reason the boot sweep refuses to isolate anything until a tenant exists.
    expect(prepared).toEqual(['fcp_orbit_pages', 'fcp_orbit_posts']);
    expect(Object.keys(db.tenantIsolation)).toEqual(['addTenantColumn']);
  });
});
