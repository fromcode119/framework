import { SystemConstants, TenantRecord, TenantResolverService, WorkspacePlanGrants, WorkspaceSale } from '@fromcode119/core';

/**
 * A selling site sets the plan on the workspaces it sold — and on nothing else.
 *
 * Pinned here: a site reaches only workspaces whose recorded seller is itself and whose recorded owner is
 * the account it names; null takes the plan back; a malformed limit never lands in a workspace.
 */

function fakeDb(memberships: Array<{ tenant_id: string; user_id: string; state?: string }>) {
  const meta = new Map<string, string>();
  let scope = '';
  const db: any = {
    withPlatformAdmin: (fn: () => unknown) => fn(),
    withTenant: async (id: string, fn: () => Promise<unknown>) => { const prev = scope; scope = id; try { return await fn(); } finally { scope = prev; } },
    find: async (table: string, query: any) => {
      if (table === SystemConstants.TABLE.TENANT_MEMBERSHIPS) return memberships.filter((row) => row.user_id === query.where.user_id).map((row) => ({ state: 'active', ...row, roles: '["admin"]' }));
      if (table === SystemConstants.TABLE.TENANTS) return [...new Set([...meta.keys()].map((k) => k.split('/')[0]))].map((id) => ({ id }));
      return [];
    },
    findOne: async (_t: string, where: any) => (meta.has(`${scope}/${where.key}`) ? { key: where.key, value: meta.get(`${scope}/${where.key}`) } : null),
    update: async (_t: string, where: any, patch: any) => { meta.set(`${scope}/${where.key}`, patch.value); },
    insert: async (_t: string, row: any) => { meta.set(`${scope}/${row.key}`, row.value); },
    delete: async (_t: string, where: any) => { meta.delete(`${scope}/${where.key}`); },
  };
  return { db, meta };
}

const PRO = { plan: { slug: 'pro', name: 'Pro' }, limits: { 'comment-replies:messagesPerMonth': 5000 }, upgradeUrl: 'https://seller.example/pricing', attribution: 'Sent with Seller' };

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
    expect(await WorkspaceSale.readPlan(db, 'mine')).toEqual({ ...PRO, details: {} });
    expect(await WorkspaceSale.readPlan(db, 'other-seller')).toBeNull();
    expect(await WorkspaceSale.readPlan(db, 'by-hand')).toBeNull();
  });

  it('reaches a site this site sold, decided by the sale and not by the kind', async () => {
    const { db } = fakeDb([{ tenant_id: 'sold-site', user_id: '7' }, { tenant_id: 'seller', user_id: '7' }]);
    await new WorkspaceSale('seller', '7').write(db, 'sold-site');

    const grants = new WorkspacePlanGrants(db);
    expect(await grants.soldTo('seller', '7')).toEqual(['sold-site']);
    expect(await grants.memberOfSoldBy('seller', '7')).toEqual(['sold-site']);
    expect(await grants.owners('seller')).toEqual(['7']);
    expect(await grants.grant('seller', '7', PRO)).toBe(1);
    expect(await WorkspaceSale.readPlan(db, 'sold-site')).toEqual({ ...PRO, details: {} });
    // The seller itself is never a sold tenant of its own, even with a sale row naming itself.
    await new WorkspaceSale('seller', '7').write(db, 'seller');
    expect(await grants.grant('seller', '7', PRO)).toBe(1);
    expect(await WorkspaceSale.readPlan(db, 'seller')).toBeNull();
  });

  it('never reaches a workspace sold to someone else, even when the account is a member', async () => {
    const { db } = fakeDb([{ tenant_id: 'theirs', user_id: '7' }]);
    await new WorkspaceSale('seller', '9').write(db, 'theirs');
    expect(await new WorkspacePlanGrants(db).grant('seller', '7', PRO)).toBe(0);
    expect(await WorkspaceSale.readPlan(db, 'theirs')).toBeNull();
  });

  it('opens nothing a site sold to someone that site has shut out, and still sets the plan on it', async () => {
    const { db } = fakeDb([{ tenant_id: 'mine', user_id: '7' }, { tenant_id: 'second', user_id: '7' }, { tenant_id: 'seller', user_id: '7', state: 'inactive' }]);
    await new WorkspaceSale('seller', '7').write(db, 'mine');
    await new WorkspaceSale('sister', '7').write(db, 'second');
    const grants = new WorkspacePlanGrants(db);
    expect(await grants.memberOfSoldBy('seller', '7')).toEqual([]);
    expect(await grants.memberOfSoldBy(['seller', 'sister'], '7')).toEqual(['second']);
    expect(await grants.grant('seller', '7', PRO)).toBe(1);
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
      attribution: `  ${'x'.repeat(250)}  `,
    });
    expect(await WorkspaceSale.readPlan(db, 'mine')).toEqual({ plan: { slug: 'free', name: 'Free' }, limits: { 'comment-replies:messagesPerMonth': 500 }, upgradeUrl: '', attribution: 'x'.repeat(WorkspacePlanGrants.ATTRIBUTION_MAX), details: {} });
  });

  it('hands the selling site\'s details on as given, and none that are not an object or too large', async () => {
    const { db } = fakeDb([{ tenant_id: 'mine', user_id: '7' }]);
    await new WorkspaceSale('seller', '7').write(db, 'mine');
    const details = { offers: [{ slug: 'pro', price: 19 }], billing: { url: 'https://seller.example/account' } };
    await new WorkspacePlanGrants(db).grant('seller', '7', { ...PRO, details });
    expect((await WorkspaceSale.readPlan(db, 'mine'))?.details).toEqual(details);
    await new WorkspacePlanGrants(db).grant('seller', '7', { ...PRO, details: ['not', 'an', 'object'] as never });
    expect((await WorkspaceSale.readPlan(db, 'mine'))?.details).toEqual({});
    await new WorkspacePlanGrants(db).grant('seller', '7', { ...PRO, details: { note: 'x'.repeat(WorkspaceSale.DETAILS_MAX) } });
    expect((await WorkspaceSale.readPlan(db, 'mine'))?.details).toEqual({});
  });

  it('lists each account this site sold a workspace to, once, and none another site sold', async () => {
    const { db } = fakeDb([]);
    await new WorkspaceSale('seller', '7').write(db, 'a');
    await new WorkspaceSale('seller', '7').write(db, 'b');
    await new WorkspaceSale('seller', '8').write(db, 'c');
    await new WorkspaceSale('another-site', '9').write(db, 'd');
    expect((await new WorkspacePlanGrants(db).owners('seller')).sort()).toEqual(['7', '8']);
    expect(await new WorkspacePlanGrants(db).owners('')).toEqual([]);
  });

  it('reaches the workspace through the site account that bought it when a console account holds it', async () => {
    // The buyer's address had a console account, so the membership (and the sale's owner) is the console account 2,
    // while the selling site keeps the subscription under its own account 763.
    const { db } = fakeDb([{ tenant_id: 'mine', user_id: '2' }]);
    await new WorkspaceSale('seller', '2', '763').write(db, 'mine');
    expect(await new WorkspacePlanGrants(db).owners('seller')).toEqual(['763']);
    expect(await new WorkspacePlanGrants(db).grant('seller', '2', PRO)).toBe(0);
    expect(await new WorkspacePlanGrants(db).grant('seller', '763', PRO)).toBe(1);
    expect((await WorkspaceSale.readPlan(db, 'mine'))?.plan.slug).toBe('pro');
    // The console still finds it for the account that holds it.
    expect(await new WorkspacePlanGrants(db).soldTo('seller', '2')).toEqual(['mine']);
  });

  it('reaches nothing once the holder left the workspace', async () => {
    const { db } = fakeDb([]);
    await new WorkspaceSale('seller', '2', '763').write(db, 'mine');
    expect(await new WorkspacePlanGrants(db).grant('seller', '763', PRO)).toBe(0);
  });

  it('reads a sale recorded without a buyer as bought by its owner', async () => {
    const { db, meta } = fakeDb([{ tenant_id: 'mine', user_id: '7' }]);
    meta.set('mine/workspace_sale', JSON.stringify({ sellerSiteId: 'seller', ownerUserId: '7' }));
    expect((await WorkspaceSale.read(db, 'mine'))?.buyerUserId).toBe('7');
    expect(await new WorkspacePlanGrants(db).grant('seller', '7', PRO)).toBe(1);
  });

  it('closes a sold site when its plan ends and opens it as it was, only where the seller chose so', async () => {
    const { db, meta } = fakeDb([{ tenant_id: 'mine', user_id: '7' }]);
    let visibility = 'public';
    const set = db.update;
    db.update = async (table: string, where: any, patch: any) => { if (table === SystemConstants.TABLE.TENANTS) visibility = patch.visibility; else await set(table, where, patch); };
    vi.spyOn(TenantResolverService, 'shared').mockReturnValue({ resolveById: async (id: string) => TenantRecord.from({ id, slug: id, state: 'active', visibility }), invalidate: () => undefined } as any);
    await new WorkspaceSale('seller', '7').write(db, 'mine');
    const grants = new WorkspacePlanGrants(db);
    await grants.grant('seller', '7', null);
    expect(visibility).toBe('public');
    meta.set(`seller/${SystemConstants.META_KEY.SIGNUP_WORKSPACE_CLOSES}`, 'true');
    await grants.grant('seller', '7', null);
    await grants.grant('seller', '7', null);
    expect([visibility, (await WorkspaceSale.read(db, 'mine'))?.closedFrom]).toEqual(['private', 'public']);
    await grants.grant('seller', '7', PRO);
    expect([visibility, (await WorkspaceSale.read(db, 'mine'))?.closedFrom]).toEqual(['public', '']);
    vi.restoreAllMocks();
  });
});
