import { describe, expect, it } from 'vitest';
import { TenantIsolationSql } from '@database/dialects/postgres/tenant/tenant-isolation-sql';
import { TenantBindingSql } from '@database/dialects/postgres/tenant/tenant-binding-sql';

describe('TenantIsolationSql', () => {
  it('keeps the raw column DEFAULT guarded with nullif so an empty setting never stamps a phantom tenant', () => {
    expect(TenantIsolationSql.currentTenantExpression()).toBe("nullif(current_setting('app.tenant_id', true), '')");
  });

  it('never emits a bare current_setting comparison', () => {
    const all = TenantIsolationSql.statementsFor('pages').join('\n');
    expect(all).toContain('nullif(');
    expect(all).not.toMatch(/=\s*current_setting\('app\.tenant_id',\s*true\)\s*\)/);
  });

  it('columnStatementsFor adds the column and its index and NEVER enables row-level security', () => {
    const statements = TenantIsolationSql.columnStatementsFor('fcp_orbit_pages').join(' ');

    expect(statements).toContain('ADD COLUMN IF NOT EXISTS');
    expect(statements).toContain('CREATE INDEX IF NOT EXISTS');
    // The half adoption runs BEFORE there are tenants. Enforcing here would hide every row on a
    // deployment that has none yet — the documented reason the boot sweep refuses to isolate
    // anything until a tenant exists.
    expect(statements).not.toContain('ROW LEVEL SECURITY');
    expect(statements).not.toContain('CREATE POLICY');
  });

  it('statementsFor is exactly the column half followed by the enforcement half', () => {
    expect(TenantIsolationSql.statementsFor('pages')).toEqual([
      ...TenantIsolationSql.columnStatementsFor('pages'),
      ...TenantIsolationSql.enforcementStatementsFor('pages'),
    ]);
  });

  it('emits column, index, enable, force and policy for a table', () => {
    const stmts = TenantIsolationSql.statementsFor('pages');
    expect(stmts[0]).toBe(
      'ALTER TABLE "pages" ADD COLUMN IF NOT EXISTS "tenant_id" TEXT '
      + "DEFAULT nullif(current_setting('app.tenant_id', true), '')",
    );
    expect(stmts[1]).toBe('CREATE INDEX IF NOT EXISTS "pages_tenant_id_idx" ON "pages" ("tenant_id")');
    expect(stmts[2]).toBe('ALTER TABLE "pages" ENABLE ROW LEVEL SECURITY');
    expect(stmts[3]).toBe('ALTER TABLE "pages" FORCE ROW LEVEL SECURITY');
    expect(stmts[4]).toBe('DROP POLICY IF EXISTS "pages_tenant_isolation" ON "pages"');
    expect(stmts[5]).toBe(
      'CREATE POLICY "pages_tenant_isolation" ON "pages" '
      + `USING (${TenantIsolationSql.predicate()}) WITH CHECK (${TenantIsolationSql.predicate()})`,
    );
  });

  it('always includes FORCE — without it the table owner reads every tenant', () => {
    expect(TenantIsolationSql.statementsFor('orders')).toContain('ALTER TABLE "orders" FORCE ROW LEVEL SECURITY');
  });

  it('binds only through the signed functions — never by setting the marker directly', () => {
    expect(TenantBindingSql.openStatement()).toBe('SELECT fc_binding_open($1, $2) AS nonce');
    expect(TenantBindingSql.bindStatement()).toBe('SELECT fc_bind($1, $2, $3)');
  });

  it('compares every policy against the VERIFIED site, never the raw setting', () => {
    expect(TenantIsolationSql.predicate()).toBe('tenant_id = (SELECT fc_bound_tenant())');
    expect(TenantIsolationSql.predicate()).not.toContain('current_setting');
  });

  it('rejects a table name that is not a plain identifier', () => {
    expect(() => TenantIsolationSql.statementsFor('pages"; DROP TABLE users; --')).toThrow(/identifier/i);
  });

  it('adds the column NULLABLE — a NOT NULL default that evaluates to NULL cannot be added to a populated table', () => {
    expect(TenantIsolationSql.statementsFor('pages')[0]).not.toContain('NOT NULL');
  });

  it('offers a parameterised backfill rather than inventing an owner for pre-tenancy rows', () => {
    expect(TenantIsolationSql.backfillStatement('pages'))
      .toBe('UPDATE "pages" SET "tenant_id" = $1 WHERE "tenant_id" IS NULL');
  });

  it('can count rows that predate tenancy and are invisible to every tenant', () => {
    expect(TenantIsolationSql.unassignedCountStatement('pages'))
      .toBe('SELECT count(*)::int AS unassigned FROM "pages" WHERE "tenant_id" IS NULL');
  });
});

describe('TenantIsolationSql — taking a tenant-less deployment back out of isolation', () => {
  it('drops every named policy, then FORCE, then RLS — in that order', () => {
    const statements = TenantIsolationSql.removalStatementsFor('media', ['media_tenant_select', 'media_tenant_delete']);
    expect(statements).toEqual([
      'DROP POLICY IF EXISTS "media_tenant_select" ON "media"',
      'DROP POLICY IF EXISTS "media_tenant_delete" ON "media"',
      'ALTER TABLE "media" NO FORCE ROW LEVEL SECURITY',
      'ALTER TABLE "media" DISABLE ROW LEVEL SECURITY',
    ]);
  });

  it('never drops the tenant_id column — repairing an installation must not lose ownership', () => {
    const statements = TenantIsolationSql.removalStatementsFor('pages', ['pages_tenant_isolation']).join(' ');
    expect(statements).not.toContain('DROP COLUMN');
    expect(statements).not.toContain('tenant_id');
  });

  it('refuses an injected table or policy name', () => {
    expect(() => TenantIsolationSql.removalStatementsFor('pages"; DROP TABLE users; --', [])).toThrow();
    expect(() => TenantIsolationSql.removalStatementsFor('pages', ['p"; DROP TABLE users; --'])).toThrow();
  });

  it('finds bespoke policies too, not only the generic *_tenant_isolation name', () => {
    // `media` carries four per-command policies; matching only the generic suffix would have left
    // it isolated, and therefore empty, on a deployment with no tenants.
    const statement = TenantIsolationSql.isolatedPoliciesStatement();
    expect(statement).toContain('pg_policies');
    expect(statement).toContain("'%\\_tenant\\_%'");
    expect(statement).not.toContain('_tenant_isolation');
  });

  it('rewrites a tenant-blind UNIQUE constraint as (cols…, tenant_id) and a unique index as (tenant_id, cols…), keeping default NULL semantics', () => {
    expect(TenantIsolationSql.scopeUniqueConstraintStatement('fcp_zeta_pages', 'fcp_zeta_pages_slug_key', ['slug']))
      .toBe('ALTER TABLE "fcp_zeta_pages" DROP CONSTRAINT "fcp_zeta_pages_slug_key", ADD CONSTRAINT "fcp_zeta_pages_slug_key" UNIQUE ("slug", "tenant_id")');
    expect(TenantIsolationSql.scopeUniqueIndexStatements('fcp_eta_meta', 'idx_fcp_eta_meta_content_unique', ['content_type', 'content_id'])).toEqual([
      'DROP INDEX IF EXISTS "idx_fcp_eta_meta_content_unique"',
      'CREATE UNIQUE INDEX "idx_fcp_eta_meta_content_unique" ON "fcp_eta_meta" ("tenant_id", "content_type", "content_id")',
    ]);
    // A partial index keeps the rows it covers: the catalog's own predicate rides along.
    expect(TenantIsolationSql.scopeUniqueIndexStatements('fcp_eta_meta', 'idx_open', ['visitor_hash'], '(ended_at IS NULL)')).toEqual([
      'DROP INDEX IF EXISTS "idx_open"',
      'CREATE UNIQUE INDEX "idx_open" ON "fcp_eta_meta" ("tenant_id", "visitor_hash") WHERE (ended_at IS NULL)',
    ]);
    expect(TenantIsolationSql.tenantBlindUniqueIndexesStatement()).toContain('pg_get_expr(x.indpred');
    expect(TenantIsolationSql.tenantBlindUniqueIndexesStatement()).not.toContain('indpred IS NULL');
  });

  it('finds tenant-blind uniques by catalog, never by a hand-kept list, and skips what a FOREIGN KEY depends on', () => {
    const constraints = TenantIsolationSql.tenantBlindUniqueConstraintsStatement();
    expect(constraints).toContain("c.contype = 'u'");
    expect(constraints).toContain("f.contype = 'f' AND f.conindid = c.conindid");
    expect(constraints).toContain('$2');
    expect(TenantIsolationSql.tenantBlindUniqueIndexesStatement()).toContain('NOT x.indisprimary');
  });

  it('refuses an injected constraint or column name in the rewrite', () => {
    expect(() => TenantIsolationSql.scopeUniqueConstraintStatement('pages', 'x"; DROP TABLE pages; --', ['slug'])).toThrow();
    expect(() => TenantIsolationSql.scopeUniqueIndexStatements('pages', 'idx', ['slug"; --'])).toThrow();
  });

  it('finds unowned rows that would collide once they share one owner, skipping NULLs and keeping a partial predicate', () => {
    const sql = TenantIsolationSql.unassignedCollisionsStatement('fcp_products', ['sku'], "(status <> 'draft'::text)", 5);
    expect(sql).toContain('t."tenant_id" IS NULL');
    expect(sql).toContain('t."sku" IS NOT NULL');
    expect(sql).toContain("((status <> 'draft'::text))");
    expect(sql).toContain('GROUP BY t."sku" HAVING count(*) > 1 LIMIT 5');
  });

  it('refuses a column name that is not an identifier', () => {
    expect(() => TenantIsolationSql.unassignedCollisionsStatement('pages', ['slug"; drop'], undefined, 5)).toThrow();
  });
});
