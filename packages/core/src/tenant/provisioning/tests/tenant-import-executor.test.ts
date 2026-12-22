import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import { IDatabaseManager } from '@fromcode119/database';
import { SystemSettingRegistry } from '@core/settings/system-setting-registry';
import { TenantArchiveManifest } from '@core/tenant/provisioning/tenant-archive-manifest';
import { TenantArchiveReader } from '@core/tenant/provisioning/tenant-archive-reader';
import { TenantColumnReference } from '@core/tenant/provisioning/tenant-column-reference';
import { TenantIdentity } from '@core/tenant/provisioning/tenant-identity';
import { TenantImportExecutor } from '@core/tenant/provisioning/tenant-import-executor';
import { TenantImportPlan } from '@core/tenant/provisioning/tenant-import-plan';
import { TenantRegistryService } from '@core/tenant/provisioning/tenant-registry-service';
import { TenantTableCatalog } from '@core/tenant/provisioning/tenant-table-catalog';
import { TenantTableDescriptor } from '@core/tenant/provisioning/tenant-table-descriptor';

/**
 * Two fictional tables that reference EACH OTHER — the shape that exposed the bug: ids used to be
 * decided and allocated per table, immediately before that table's own inserts, in dependency order.
 * A cycle's tie-break ("whichever came first goes first") inserts one of the two tables before the
 * other even gets its ids allocated, so its reference to the not-yet-processed table resolved to the
 * SOURCE id — stale the moment the other table's rows land on new ones. Allocating every table's ids
 * before any row of any table is inserted (this test's subject) fixes that regardless of order.
 */
describe('TenantImportExecutor — ids are allocated for every table before any row is inserted', () => {
  it('re-points a reference to a table this dependency order inserts AFTER it', async () => {
    const refAtoB = new TenantColumnReference('fcp_widgets_a', 'link', 'fcp_widgets_b', 'schema');
    const refBtoA = new TenantColumnReference('fcp_widgets_b', 'link', 'fcp_widgets_a', 'schema');
    const a = new TenantTableDescriptor('fcp_widgets_a', { id: 'integer', tenant_id: 'text', link: 'integer' }, true, 'fcp_widgets_a_id_seq', [refAtoB]);
    const b = new TenantTableDescriptor('fcp_widgets_b', { id: 'integer', tenant_id: 'text', link: 'integer' }, true, 'fcp_widgets_b_id_seq', [refBtoA]);
    const tables = TenantTableCatalog.inDependencyOrder([a, b]);
    // Confirms the premise this test relies on: "b" is inserted first, so if ids were still allocated
    // per table (the old behaviour) "a" would not have its new ids yet when "b.link" is re-pointed.
    expect(tables.map((t) => t.name)).toEqual(['fcp_widgets_b', 'fcp_widgets_a']);

    const rowsByTable: Record<string, Array<Record<string, unknown>>> = {
      fcp_widgets_a: [{ id: 1, link: null }],
      fcp_widgets_b: [{ id: 1, link: 1 }], // points at fcp_widgets_a's archived id 1
    };
    const insertedRows: Record<string, Array<Record<string, unknown>>> = { fcp_widgets_a: [], fcp_widgets_b: [] };
    const bases: Record<string, number> = { fcp_widgets_a_id_seq: 1000, fcp_widgets_b_id_seq: 2000 };

    const db = {
      withTenant: vi.fn(async (_tenantId: string, fn: () => Promise<void>) => fn()),
      // Deliberately a table whose key is still `id` alone: this test is about what the executor does
      // when it DOES have to renumber — allocate every id up front, then repoint the references,
      // including one pointing at a table the dependency order has not reached yet. On a per-tenant
      // key there is nothing to renumber and nothing here would be exercised.
      supportsTenantIsolation: () => true,
      tenantIsolation: { keysPerTenant: vi.fn(async () => false), scopeUniqueRules: vi.fn(async () => undefined) },
      queryRaw: vi.fn(async (sql: string, params: unknown[] = []) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return [];
        const seqMatch = /"(fcp_widgets_[ab]_id_seq)"/.exec(sql);
        if (seqMatch && sql.includes('is_called')) return [{ last_value: bases[seqMatch[1]], is_called: true }];
        if (seqMatch && sql.includes('nextval') && sql.includes('generate_series')) {
          const base = bases[seqMatch[1]];
          const count = Number(params[0]);
          return Array.from({ length: count }, (_, index) => ({ id: base + 1 + index }));
        }
        if (sql.startsWith('INSERT INTO')) {
          const insertMatch = /INSERT INTO "([^"]+)" \(([^)]+)\)/.exec(sql);
          if (insertMatch) {
            const table = insertMatch[1];
            const columns = insertMatch[2].split(',').map((c) => c.trim().replace(/"/g, ''));
            (insertedRows[table] ??= []).push(Object.fromEntries(columns.map((column, index) => [column, params[index]])));
          }
          return [];
        }
        return [];
      }),
    } as unknown as IDatabaseManager;

    const manifest = new TenantArchiveManifest(
      1, '2026-01-01T00:00:00.000Z', '0.0.0', 'tenant',
      { id: 'widgets-cycle', slug: 'widgets-cycle', primaryHost: 'widgets-cycle.test', hostAliases: [], state: 'active', kind: 'site', appearance: '' },
      [], null,
      [
        { name: 'fcp_widgets_a', rows: 1, columns: ['id', 'link'], hasSerialId: true },
        { name: 'fcp_widgets_b', rows: 1, columns: ['id', 'link'], hasSerialId: true },
      ],
      0, { count: 0, bytes: 0 }, [],
    );
    const reader = {
      manifest,
      rows: async function* rows(table: string) { for (const row of rowsByTable[table] ?? []) yield row; },
      users: async function* users() { /* none */ },
      fileNames: () => [],
      filePath: () => null,
      close: () => undefined,
    } as unknown as TenantArchiveReader;

    const registry = {
      count: vi.fn(async () => 1),
      create: vi.fn(async () => ({ id: 'tenant-1', slug: 'widgets-cycle' })),
      remove: vi.fn(async () => undefined),
    } as unknown as TenantRegistryService;

    const identity = TenantIdentity.from({ id: 'tenant-1', slug: 'widgets-cycle', primaryHost: 'widgets-cycle.test', kind: 'site' });
    const plan = new TenantImportPlan(manifest, [], [], null, { total: 0, existing: 0, toCreate: 0 }, { count: 0, bytes: 0, colliding: 0 }, [], []);

    await new TenantImportExecutor(db, registry, tables, '/tmp/fc-executor-test-uploads').execute(reader, identity, plan);

    const bRow = insertedRows.fcp_widgets_b[0];
    // Not the archived id (1) and not `null` — the NEW id "a"'s row 1 was allocated, even though "b"
    // (and its reference to "a") was inserted first.
    expect(bRow.link).toBe(bases.fcp_widgets_a_id_seq + 1);
  });
});

/**
 * Export warnings (written into the archive at export time) used to be merged into `warnings` and
 * so reached the post-import result screen for free. Splitting them into their own
 * `plan.exportWarnings` left `TenantImportResult` with nowhere to carry them — this is the executor
 * half of that fix; `page.client.tsx` renders `result.exportWarnings` in its own section.
 */
describe('TenantImportExecutor — export warnings carry through to the result', () => {
  it('puts plan.exportWarnings on the result, kept apart from the decision warnings', async () => {
    const db = {
      withTenant: vi.fn(async (_tenantId: string, fn: () => Promise<void>) => fn()),
      supportsTenantIsolation: () => true,
      tenantIsolation: { keysPerTenant: vi.fn(async () => false), scopeUniqueRules: vi.fn(async () => undefined) },
      queryRaw: vi.fn(async (sql: string) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return [];
        return [];
      }),
    } as unknown as IDatabaseManager;

    const manifest = new TenantArchiveManifest(
      1, '2026-01-01T00:00:00.000Z', '0.0.0', 'tenant',
      { id: 'export-warn-co', slug: 'export-warn-co', primaryHost: 'export-warn-co.test', hostAliases: [], state: 'active', kind: 'site', appearance: '' },
      [], null, [], 0, { count: 0, bytes: 0 }, [],
    );
    const reader = {
      manifest,
      rows: async function* rows() { /* none */ },
      users: async function* users() { /* none */ },
      fileNames: () => [],
      filePath: () => null,
      close: () => undefined,
    } as unknown as TenantArchiveReader;

    const registry = {
      count: vi.fn(async () => 1),
      create: vi.fn(async () => ({ id: 'tenant-2', slug: 'export-warn-co' })),
      remove: vi.fn(async () => undefined),
    } as unknown as TenantRegistryService;

    const identity = TenantIdentity.from({ id: 'tenant-2', slug: 'export-warn-co', primaryHost: 'export-warn-co.test', kind: 'site' });
    const plan = new TenantImportPlan(
      manifest, [], [], null, { total: 0, existing: 0, toCreate: 0 }, { count: 0, bytes: 0, colliding: 0 },
      [], ['a decision this import makes'], ['written into the archive at export time'],
    );

    const result = await new TenantImportExecutor(db, registry, [], '/tmp/fc-executor-test-uploads').execute(reader, identity, plan);

    expect(result.warnings).toEqual(['a decision this import makes']);
    expect(result.exportWarnings).toEqual(['written into the archive at export time']);
  });
});

/**
 * `_system_meta` end to end: a platform key never reaches the destination table as a tenant row (the
 * rowFilter drops it before the inserter ever sees it), and a non-platform key — a tenant's own
 * integration settings — lands OWNED by the destination tenant, via the upsert the row inserter now
 * uses for this naturally-keyed table.
 */
describe('TenantImportExecutor — _system_meta rows land owned by the destination tenant', () => {
  it('drops the platform-key row and stamps the tenant-owned row with the new tenant\'s id', async () => {
    const [platformKey] = SystemSettingRegistry.platformKeys();
    const insertedMeta: Array<{ sql: string; params: unknown[] }> = [];
    const db = {
      withTenant: vi.fn(async (_tenantId: string, fn: () => Promise<void>) => fn()),
      queryRaw: vi.fn(async (sql: string, params: unknown[] = []) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return [];
        if (sql.startsWith('INSERT INTO "_system_meta"')) {
          insertedMeta.push({ sql, params });
          return [];
        }
        return [];
      }),
    } as unknown as IDatabaseManager;

    const metaTable = new TenantTableDescriptor(
      '_system_meta', { key: 'text', value: 'text', tenant_id: 'text' }, false, null, [], new Set(), null, null, false, ['key'],
    );

    const manifest = new TenantArchiveManifest(
      1, '2026-01-01T00:00:00.000Z', '0.0.0', 'tenant',
      { id: 'meta-co', slug: 'meta-co', primaryHost: 'meta-co.test', hostAliases: [], state: 'active', kind: 'site', appearance: '' },
      [], null,
      [{ name: '_system_meta', rows: 2, columns: ['key', 'value'], hasSerialId: false }],
      0, { count: 0, bytes: 0 }, [],
    );
    const rowsByTable: Record<string, Array<Record<string, unknown>>> = {
      _system_meta: [
        { key: platformKey, value: 'a deployment truth this tenant cannot own' },
        { key: 'integration_shipping_provider', value: '{"username":"abc"}' },
      ],
    };
    const reader = {
      manifest,
      rows: async function* rows(table: string) { for (const row of rowsByTable[table] ?? []) yield row; },
      users: async function* users() { /* none */ },
      fileNames: () => [],
      filePath: () => null,
      close: () => undefined,
    } as unknown as TenantArchiveReader;

    const registry = {
      count: vi.fn(async () => 1),
      create: vi.fn(async () => ({ id: 'tenant-meta-1', slug: 'meta-co' })),
      remove: vi.fn(async () => undefined),
    } as unknown as TenantRegistryService;

    const identity = TenantIdentity.from({ id: 'tenant-meta-1', slug: 'meta-co', primaryHost: 'meta-co.test', kind: 'site' });
    const plan = new TenantImportPlan(manifest, [], [], null, { total: 0, existing: 0, toCreate: 0 }, { count: 0, bytes: 0, colliding: 0 }, [], []);

    await new TenantImportExecutor(db, registry, [metaTable], '/tmp/fc-executor-test-uploads').execute(reader, identity, plan);

    // The platform key never became a row of this tenant at all.
    expect(insertedMeta).toHaveLength(1);
    const [meta] = insertedMeta;
    const columns = /INSERT INTO "_system_meta" \(([^)]+)\)/.exec(meta.sql)![1].split(',').map((c) => c.trim().replace(/"/g, ''));
    const written = Object.fromEntries(columns.map((column, index) => [column, meta.params[index]]));
    expect(written.key).toBe('integration_shipping_provider');
    expect(written.tenant_id).toBe('tenant-meta-1');
    expect(meta.sql).toContain('ON CONFLICT ("key", "tenant_id")');
  });
});

/** A fresh installation has no sites, so its unique values are still unique across the whole table. */
describe('TenantImportExecutor — the first site of an installation', () => {
  const table = new TenantTableDescriptor('fcp_widgets', { id: 'integer', tenant_id: 'text' }, false, null, []);
  const manifest = new TenantArchiveManifest(
    1, '2026-01-01T00:00:00.000Z', '0.0.0', 'tenant',
    { id: 'first-co', slug: 'first-co', primaryHost: 'first-co.test', hostAliases: [], state: 'active', kind: 'site', appearance: '' },
    [], null, [{ name: 'fcp_widgets', rows: 1, columns: ['id'], hasSerialId: false }], 1, { count: 1, bytes: 1 }, [],
  );
  const identity = TenantIdentity.from({ id: 'first-co', slug: 'first-co', primaryHost: 'first-co.test', kind: 'site' });
  const plan = new TenantImportPlan(manifest, [], [], null, { total: 0, existing: 0, toCreate: 0 }, { count: 1, bytes: 1, colliding: 0 }, [], []);

  async function run(sites: number, uploads: string, failsAt = 'never') {
    const picture = path.join(uploads, 'picture.txt');
    fs.writeFileSync(picture, 'x');
    const scopeUniqueRules = vi.fn(async () => undefined);
    const db = {
      withTenant: vi.fn(async (_tenantId: string, fn: () => Promise<void>) => fn()),
      supportsTenantIsolation: () => true,
      tenantIsolation: { keysPerTenant: vi.fn(async () => false), scopeUniqueRules },
      queryRaw: vi.fn(async (sql: string) => { if (sql.startsWith(failsAt)) throw new Error('duplicate key'); return []; }),
    } as unknown as IDatabaseManager;
    const reader = {
      manifest, rows: async function* rows() { yield { id: 1 }; }, users: async function* users() { /* none */ },
      fileNames: () => ['picture.txt'], filePath: () => picture, close: () => undefined,
    } as unknown as TenantArchiveReader;
    const registry = { count: vi.fn(async () => sites), create: vi.fn(async () => ({ id: 'first-co', slug: 'first-co' })), remove: vi.fn(async () => undefined) } as unknown as TenantRegistryService;
    const outcome = await new TenantImportExecutor(db, registry, [table], path.join(uploads, 'in')).execute(reader, identity, plan).then(() => 'done', (error: Error) => error.message);
    const stored = fs.existsSync(path.join(uploads, 'in')) ? (fs.readdirSync(path.join(uploads, 'in'), { recursive: true }) as string[]).filter((name) => name.endsWith('.txt')) : [];
    return { outcome, stored, scopeUniqueRules };
  }

  it('makes the archived tables unique within a site first, and only when there is no site yet', async () => {
    const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-first-site-'));
    expect((await run(0, uploads)).scopeUniqueRules).toHaveBeenCalledWith('fcp_widgets');
    expect((await run(2, uploads)).scopeUniqueRules).not.toHaveBeenCalled();
    fs.rmSync(uploads, { recursive: true });
  });

  it('takes its files back when the rows are refused, so a second try finds their names free', async () => {
    const uploads = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-first-site-'));
    expect(await run(0, uploads, 'INSERT INTO "fcp_widgets"')).toMatchObject({ outcome: 'duplicate key', stored: [] });
    expect((await run(0, uploads)).stored).toHaveLength(1);
    fs.rmSync(uploads, { recursive: true });
  });
});
