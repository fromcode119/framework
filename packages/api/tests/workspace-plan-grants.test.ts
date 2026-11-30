import { SystemConstants, WorkspacePlanGrants, WorkspaceSale } from '@fromcode119/core';

/**
 * A selling site sets the plan on the workspaces it sold — and on nothing else.
 *
 * Pinned here: a site reaches only workspaces whose recorded seller is itself and whose recorded owner is
 * the account it names; null takes the plan back; a malformed limit never lands in a workspace.
 */

function fakeDb(memberships: Array<{ tenant_id: string; user_id: string }>) {
  const meta = new Map<string, string>();
  let scope = '';
  const db: any = {
    withPlatformAdmin: (fn: () => unknown) => fn(),
    withTenant: async (id: string, fn: () => Promise<unknown>) => { const prev = scope; scope = id; try { return await fn(); } finally { scope = prev; } },
    find: async (table: string, query: any) => (table === SystemConstants.TABLE.TENANT_MEMBERSHIPS
      ? memberships.filter((row) => row.user_id === query.where.user_id).map((row) => ({ ...row, roles: '["admin"]', state: 'active' }))
      : []),
    findOne: async (_t: string, where: any) => (meta.has(`${scope}/${where.key}`) ? { key: where.key, value: meta.get(`${scope}/${where.key}`) } : null),
    update: async (_t: string, where: any, patch: any) => { meta.set(`${scope}/${where.key}`, patch.value); },
    insert: async (_t: string, row: any) => { meta.set(`${scope}/${row.key}`, row.value); },
    delete: async (_t: string, where: any) => { meta.delete(`${scope}/${where.key}`); },
  };
  return { db, meta };
}

const PRO = { plan: { slug: 'pro', name: 'Pro' }, limits: { 'comment-replies:messagesPerMonth': 5000 }, upgradeUrl: 'https://seller.example/pricing' };

describe('WorkspacePlanGrants', () => {
  it('sets the plan only on workspaces this site sold this account', async () => {
    const { db } = fakeDb([
      { tenant_id: 'mine', user_id: '7' },
      { tenant_id: 'other-seller', user_id: '7' },
      { tenant_id: 'by-hand', user_id: '7' },
      { tenant_id: 'seller', user_id: '7' },
    ]);
    await new WorkspaceSale('seller', '7').write(db, 'mine');
    await new WorkspaceSale('another-site', '7').write(db, 'other-seller');

    expect(await new WorkspacePlanGrants(db).grant('seller', '7', PRO)).toBe(1);
    expect(await WorkspaceSale.readPlan(db, 'mine')).toEqual(PRO);
    expect(await WorkspaceSale.readPlan(db, 'other-seller')).toBeNull();
    expect(await WorkspaceSale.readPlan(db, 'by-hand')).toBeNull();
  });

  it('never reaches a workspace sold to someone else, even when the account is a member', async () => {
    const { db } = fakeDb([{ tenant_id: 'theirs', user_id: '7' }]);
    await new WorkspaceSale('seller', '9').write(db, 'theirs');
    expect(await new WorkspacePlanGrants(db).grant('seller', '7', PRO)).toBe(0);
    expect(await WorkspaceSale.readPlan(db, 'theirs')).toBeNull();
  });

  it('takes the plan back with null', async () => {
    const { db } = fakeDb([{ tenant_id: 'mine', user_id: '7' }]);
    await new WorkspaceSale('seller', '7').write(db, 'mine');
    await new WorkspacePlanGrants(db).grant('seller', '7', PRO);
    await new WorkspacePlanGrants(db).grant('seller', '7', null);
    expect(await WorkspaceSale.readPlan(db, 'mine')).toBeNull();
  });

  it('drops malformed limits and a non-http upgrade address', async () => {
    const { db } = fakeDb([{ tenant_id: 'mine', user_id: '7' }]);
    await new WorkspaceSale('seller', '7').write(db, 'mine');
    await new WorkspacePlanGrants(db).grant('seller', '7', {
      plan: { slug: 'free', name: 'Free' },
      limits: { 'comment-replies:messagesPerMonth': 500, 'no colon': 1, 'x:negative': -5, 'x:nan': Number.NaN },
      upgradeUrl: 'javascript:alert(1)',
    });
    expect(await WorkspaceSale.readPlan(db, 'mine')).toEqual({ plan: { slug: 'free', name: 'Free' }, limits: { 'comment-replies:messagesPerMonth': 500 }, upgradeUrl: '' });
  });
});
