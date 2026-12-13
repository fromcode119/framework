import { describe, expect, it } from 'vitest';
import { SystemConstants } from '@core/constants/system.constants';
import { WorkspaceSale } from '@core/tenant/workspace-sale';
import { WorkspaceSaleBuyerMigration } from '@core/database/migrations/090_workspace_sale_buyer';

/**
 * Migration 90 gives a sale held by a console account back the selling site's account that bought it — only
 * when the person proved the address on that site account; an address alone never names a buyer.
 */
function fakeDb(users: any[], proofs: Array<{ key: string; value: string; tenant_id: string | null }>) {
  const meta = new Map<string, string>();
  let scope = '';
  const db: any = {
    getColumns: async () => ['id'],
    withPlatformAdmin: (fn: () => unknown) => fn(),
    withTenant: async (id: string, fn: () => Promise<unknown>) => { const prev = scope; scope = id; try { return await fn(); } finally { scope = prev; } },
    find: async (table: string, query: any) => {
      if (table === SystemConstants.TABLE.TENANTS) return [{ id: 'seller', circle_id: '' }, { id: 'ws' }, { id: 'ws-unproven' }];
      if (table === SystemConstants.TABLE.META) return proofs.filter((row) => row.key === query.where.key);
      return [];
    },
    findOne: async (table: string, where: any) => {
      if (table === SystemConstants.TABLE.USERS) {
        return users.find((user) => Object.entries(where).every(([key, value]) => (key === 'account_scope' ? user.accountScope : user[key]) === value)) ?? null;
      }
      return meta.has(`${scope}/${where.key}`) ? { key: where.key, value: meta.get(`${scope}/${where.key}`) } : null;
    },
    update: async (_t: string, where: any, patch: any) => { meta.set(`${scope}/${where.key}`, patch.value); },
    insert: async (_t: string, row: any) => { meta.set(`${scope}/${row.key}`, row.value); },
  };
  return db;
}

describe('WorkspaceSaleBuyerMigration', () => {
  it('names the proven site account as buyer, and leaves a sale whose site account never proved the address', async () => {
    const db = fakeDb([
      { id: 2, email: 'kim@example.com', accountScope: 'console' },
      { id: 763, email: 'kim@example.com', accountScope: 'site:seller' },
      { id: 3, email: 'eve@example.com', accountScope: 'console' },
      { id: 800, email: 'eve@example.com', accountScope: 'site:seller' },
    ], [
      { key: 'user:763:email_proven', value: 'kim@example.com', tenant_id: null },
      { key: 'user:800:email_proven', value: 'other@example.com', tenant_id: null },
    ]);
    await new WorkspaceSale('seller', '2').write(db, 'ws');
    await new WorkspaceSale('seller', '3').write(db, 'ws-unproven');

    await new WorkspaceSaleBuyerMigration().up(db);

    expect((await WorkspaceSale.read(db, 'ws'))?.buyerUserId).toBe('763');
    expect((await WorkspaceSale.read(db, 'ws'))?.ownerUserId).toBe('2');
    expect((await WorkspaceSale.read(db, 'ws-unproven'))?.buyerUserId).toBe('3');
  });
});
