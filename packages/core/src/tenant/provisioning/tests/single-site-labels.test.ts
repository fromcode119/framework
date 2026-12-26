import { describe, expect, it, vi } from 'vitest';
import { SingleSiteLabelChoice } from '@core/tenant/provisioning/enums/single-site-label-choice.enum';
import { SingleSiteLabels } from '@core/tenant/provisioning/single-site-labels';
import { TenantAdoptionService } from '@core/tenant/provisioning/tenant-adoption-service';
import { TenantTableDescriptor } from '@core/tenant/provisioning/tenant-table-descriptor';

/** A plugin that filed its register under "single-site" showed an empty one the day a second site was added. */
describe('records a plugin filed under its own word for the only site', () => {
  const table = (name: string, pluginSlug: string | null = 'guestbook', columns: Record<string, string> = { scope: 'text' }) =>
    new TenantTableDescriptor(name, { id: 'integer', tenant_id: 'text', ...columns }, true, null, [], new Set(), pluginSlug);

  const database = (values: Record<string, Array<{ value: string | null; rows: number }>>) => {
    const writes: Array<{ sql: string; params: unknown[] }> = [];
    return {
      writes,
      tenantIsolation: { unassignedCollisions: async () => [], assignUnassigned: async (name: string) => { writes.push({ sql: `STAMP ${name}`, params: [] }); return 1; }, countUnassigned: async () => 0 },
      tableExists: async () => false,
      queryRaw: vi.fn(async (sql: string, params: unknown[] = []) => {
        const read = /^SELECT "\w+" AS "value".*FROM "(\w+)"/.exec(sql);
        if (read) return (values[read[1]] ?? []).slice(0, 2);
        writes.push({ sql, params });
        return [];
      }),
    };
  };

  const adoption = (db: ReturnType<typeof database>, tables: TenantTableDescriptor[]) => {
    const registry = { count: async () => 0, create: vi.fn(async () => ({ id: 'shop', slug: 'shop' })), remove: vi.fn() };
    return { registry, service: new TenantAdoptionService(db as any, registry as any, tables) };
  };

  it('finds one word used by every record, and nothing that merely shares the column name', async () => {
    const db = database({
      fcp_guestbook_register: [{ value: 'single-site', rows: 3 }],
      fcp_guestbook_rules: [{ value: 'category', rows: 4 }],
      fcp_guestbook_mixed: [{ value: 'single-site', rows: 1 }, { value: 'other', rows: 1 }],
      fcp_guestbook_empty: [],
      _system_things: [{ value: 'default', rows: 1 }],
    });
    const tables = [table('fcp_guestbook_register'), table('fcp_guestbook_rules'), table('fcp_guestbook_mixed'), table('fcp_guestbook_empty'), table('_system_things', null)];

    expect(await new SingleSiteLabels(db as any).find(tables)).toEqual([
      { plugin: 'guestbook', table: 'fcp_guestbook_register', column: 'scope', value: 'single-site', rows: 3 },
    ]);
  });

  it('stops adoption and asks, before anything is written', async () => {
    const db = database({ fcp_guestbook_register: [{ value: 'single-site', rows: 1 }] });
    const { service, registry } = adoption(db, [table('fcp_guestbook_register')]);

    await expect(service.adopt({ id: 'shop' } as any)).rejects.toMatchObject({
      statusCode: 409,
      siteLabels: { siteId: 'shop', found: [{ plugin: 'guestbook', value: 'single-site' }] },
    });
    expect(registry.create).not.toHaveBeenCalled();
    expect(db.writes).toEqual([]);
  });

  it('renames inside the same transaction, before the rows get their owner', async () => {
    const db = database({ fcp_guestbook_register: [{ value: 'single-site', rows: 1 }] });
    const { service } = adoption(db, [table('fcp_guestbook_register')]);

    const outcome = await service.adopt({ id: 'shop' } as any, SingleSiteLabelChoice.RENAME);

    const steps = db.writes.map((write) => write.sql);
    const renamed = steps.findIndex((sql) => sql.startsWith('UPDATE "fcp_guestbook_register" SET "scope"'));
    expect(db.writes[renamed].params).toEqual(['shop', 'single-site']);
    expect(steps.indexOf('BEGIN')).toBeLessThan(renamed);
    expect(renamed).toBeLessThan(steps.indexOf('STAMP fcp_guestbook_register'));
    expect(outcome.renamed).toHaveLength(1);
  });

  it('leaves them alone when the operator keeps them', async () => {
    const db = database({ fcp_guestbook_register: [{ value: 'single-site', rows: 1 }] });
    const { service } = adoption(db, [table('fcp_guestbook_register')]);

    const outcome = await service.adopt({ id: 'shop' } as any, SingleSiteLabelChoice.KEEP);

    expect(outcome.renamed).toEqual([]);
    expect(db.writes.some((write) => write.sql.startsWith('UPDATE "fcp_guestbook_register"'))).toBe(false);
  });
});
