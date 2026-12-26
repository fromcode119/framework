import { SystemConstants, WorkspaceConsoleHandoff, WorkspacePlanGrants, WorkspaceSale } from '@fromcode119/core';

/**
 * Signed in on the site that sold a workspace, the person opens its console without signing in again.
 *
 * Pinned here: the key works once, only on the workspace it names, only for a minute; a newer key retires
 * the older one; and the site finds only workspaces it sold to this very account.
 */
function fakeDb(memberships: Array<{ tenant_id: string; user_id: string }> = []) {
  const meta = new Map<string, string>();
  let scope = '';
  const k = (key: string) => `${scope}/${key}`;
  const db: any = {
    withPlatformAdmin: (fn: () => unknown) => fn(),
    withTenant: async (id: string, fn: () => Promise<unknown>) => { const prev = scope; scope = id; try { return await fn(); } finally { scope = prev; } },
    find: async (table: string, query: any) => (table === SystemConstants.TABLE.TENANT_MEMBERSHIPS
      ? memberships.filter((row) => row.user_id === query.where.user_id).map((row) => ({ ...row, roles: '["admin"]', state: 'active' })) : []),
    findOne: async (_t: string, where: any) => (meta.has(k(where.key)) ? { key: where.key, value: meta.get(k(where.key)) } : null),
    update: async (_t: string, where: any, patch: any) => {
      if (!meta.has(k(where.key)) || ('value' in where && meta.get(k(where.key)) !== where.value)) return null;
      meta.set(k(where.key), patch.value); return { key: where.key };
    },
    insert: async (_t: string, row: any) => { meta.set(k(row.key), row.value); },
    delete: async (_t: string, where: any) => { meta.delete(k(where.key)); },
  };
  return { db, meta };
}

describe('WorkspaceConsoleHandoff', () => {
  it('signs the account in on the named workspace, once', async () => {
    const { db } = fakeDb();
    const handoff = new WorkspaceConsoleHandoff(db);
    const token = await handoff.issue('7', 'ws-1', 'seller');
    expect(await handoff.spend(token, 'ws-1')).toEqual({ userId: '7', sellerSiteId: 'seller', openedBy: '' });
    expect(await handoff.spend(token, 'ws-1')).toBeNull();
  });

  it('opens no other workspace, and is gone after the attempt', async () => {
    const { db } = fakeDb();
    const handoff = new WorkspaceConsoleHandoff(db);
    const token = await handoff.issue('7', 'ws-1', 'seller');
    expect(await handoff.spend(token, 'ws-2')).toBeNull();
    expect(await handoff.spend(token, 'ws-1')).toBeNull();
  });

  it('on the seller\'s customers\' console, opens the workspace the key names, once, for that seller only', async () => {
    const { db } = fakeDb();
    const handoff = new WorkspaceConsoleHandoff(db);
    const token = await handoff.issue('7', 'ws-1', 'seller');
    expect(await handoff.spendOnCustomerConsole(token, 'seller')).toEqual({ userId: '7', tenantId: 'ws-1', sellerSiteId: 'seller', openedBy: '' });
    expect(await handoff.spendOnCustomerConsole(token, 'seller')).toBeNull();
    const other = await handoff.issue('8', 'ws-2', 'seller');
    expect(await handoff.spendOnCustomerConsole(other, 'another-site')).toBeNull();
  });

  it('expires after a minute', async () => {
    const { db } = fakeDb();
    const handoff = new WorkspaceConsoleHandoff(db);
    const now = Date.now();
    const token = await handoff.issue('7', 'ws-1', 'seller', now);
    expect(await handoff.spend(token, 'ws-1', now + WorkspaceConsoleHandoff.TTL_MS + 1)).toBeNull();
  });

  it('retires an unspent key when a newer one is issued, and stores no raw key', async () => {
    const { db, meta } = fakeDb();
    const handoff = new WorkspaceConsoleHandoff(db);
    const first = await handoff.issue('7', 'ws-1', 'seller');
    const second = await handoff.issue('7', 'ws-1', 'seller');
    expect([...meta.keys()].some((key) => key.includes(first) || key.includes(second))).toBe(false);
    expect(await handoff.spend(first, 'ws-1')).toBeNull();
    expect(await handoff.spend(second, 'ws-1')).toEqual({ userId: '7', sellerSiteId: 'seller', openedBy: '' });
  });

  it('remembers the session it was issued from', async () => {
    const handoff = new WorkspaceConsoleHandoff(fakeDb().db);
    const token = await handoff.issue('7', 'ws-1', 'seller', Date.now(), 'session-on-the-site');
    expect((await handoff.spendOnCustomerConsole(token, ['seller']))?.openedBy).toBe('session-on-the-site');
  });

  it('refuses an empty key or workspace', async () => {
    const { db } = fakeDb();
    expect(await new WorkspaceConsoleHandoff(db).spend('', 'ws-1')).toBeNull();
    expect(await new WorkspaceConsoleHandoff(db).spend('x', '')).toBeNull();
  });
});

describe('WorkspacePlanGrants.soldTo', () => {
  it('lists only workspaces this site sold this account, never the site itself', async () => {
    const { db } = fakeDb([
      { tenant_id: 'mine', user_id: '7' }, { tenant_id: 'other-seller', user_id: '7' },
      { tenant_id: 'sold-to-someone-else', user_id: '7' }, { tenant_id: 'seller', user_id: '7' },
    ]);
    await new WorkspaceSale('seller', '7').write(db, 'mine');
    await new WorkspaceSale('another-site', '7').write(db, 'other-seller');
    await new WorkspaceSale('seller', '9').write(db, 'sold-to-someone-else');
    expect(await new WorkspacePlanGrants(db).soldTo('seller', '7')).toEqual(['mine']);
    expect(await new WorkspacePlanGrants(db).soldTo('', '7')).toEqual([]);
  });
});
