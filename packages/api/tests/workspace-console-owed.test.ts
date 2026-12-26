import { AuthControllerConsoleHandoff } from '@api/controllers/auth/auth-controller-console-handoff';
import { RequestContextUtils, TenantResolverService, WorkspaceConsoleHandoff, WorkspacePlanGrants } from '@fromcode119/core';

/**
 * An existing account that signed up before the site sold workspaces gets its workspace when it opens the
 * console, once, with a proved email — the site's own staff included: signing in is the same for everyone.
 */
function controller(user: any, offered: boolean, verified = true) {
  const owed = {
    offerFor: async () => ({ enabled: offered }),
    remember: vi.fn(async () => undefined),
    settle: vi.fn(async () => ({ slug: 'a', host: 'a.example.test', url: 'https://a.example.test/' })),
  };
  const c: any = Object.create(AuthControllerConsoleHandoff.prototype);
  c.pendingWorkspaces = owed;
  c.db = {
    findOne: async () => user,
    find: async () => (user?.roles?.includes('admin') ? [{ tenant_id: 'site-1', user_id: '9', roles: '["admin"]', state: 'active' }] : []),
    withPlatformAdmin: (fn: () => unknown) => fn(),
  };
  c.isAnonymousAccount = async () => false;
  c.isValidEmail = () => true;
  c.normalizeEmail = (e: string) => e;
  c.requiresEmailVerification = async () => !verified;
  c.getRequestHostAndProto = () => ({ host: 'h', proto: 'https' });
  return { c, owed };
}
const call = (c: any) => c.settleOwedWorkspace({}, 'site-1', '9');

describe('settleOwedWorkspace', () => {
  it('creates the workspace for a verified non-operator account (any role) on a site that sells one', async () => {
    const { c, owed } = controller({ id: 9, email: 'a@b.test', roles: ['comment-replies-reviewer'], firstName: 'Meta', lastName: 'Reviewer' }, true);
    expect(await call(c)).toBe(true);
    expect(owed.remember).toHaveBeenCalledWith('9', 'site-1', 'Meta Reviewer');
  });

  it("creates it for the site's own staff too, who sign in like anyone else", async () => {
    const { c, owed } = controller({ id: 9, email: 'a@b.test', roles: ['admin'] }, true);
    expect(await call(c)).toBe(true);
    expect(owed.settle).toHaveBeenCalled();
  });

  it('leaves unverified accounts and sites that sell none alone', async () => {
    for (const [user, offered, verified] of [
      [{ id: 9, email: 'a@b.test', roles: ['customer'] }, true, false],
      [{ id: 9, email: 'a@b.test', roles: ['customer'] }, false, true],
    ] as const) {
      const { c, owed } = controller(user, offered, verified);
      expect(await call(c)).toBe(false);
      expect(owed.settle).not.toHaveBeenCalled();
    }
  });
});

describe('workspaceConsole', () => {
  const site = (consoleHost: string) => ({ customerConsoleHosts: () => (consoleHost ? [consoleHost] : []), primaryHost: 'shop.example.test' });
  function answer(consoleHost: string, soldWorkspace: string, accounts: any[] = [], proven = true, invitedInto = '') {
    const c: any = Object.create(AuthControllerConsoleHandoff.prototype);
    c.getRequestHostAndProto = () => ({ host: 'shop.example.test:443', proto: 'https' });
    c.settleOwedWorkspace = async () => false;
    c.isEmailProven = async () => proven;
    c.db = {
      withPlatformAdmin: (fn: () => unknown) => fn(),
      find: async (_table: string, { where }: any) => [{ tenant_id: 'site-1', user_id: '9', state: 'active' }, ...[soldWorkspace, invitedInto].filter(Boolean).map((tenant_id) => ({ tenant_id, user_id: owner, state: 'active' }))]
        .filter((membership) => where.user_id.in.includes(membership.user_id)),
      findOne: async (_table: string, where: any) => accounts.find((a) => (where.id !== undefined ? a.id === where.id : a.email === where.email && a.account_scope === where.account_scope)) ?? null,
    };
    const json = vi.fn();
    // The workspace's member: the console account with the site account's address when there is one.
    const owner = String(accounts.find((a) => a.account_scope === 'console')?.id ?? '9');
    let issue: any;
    const mock = () => {
      vi.spyOn(TenantResolverService.prototype, 'resolveById').mockImplementation(async (id: string) => (id === 'site-1' ? site(consoleHost) : { primaryHost: 'ws.example.test', customerConsoleHosts: () => [] }) as any);
      vi.spyOn(WorkspacePlanGrants.prototype, 'soldTo').mockImplementation(async (_site: string, person: string) => (soldWorkspace && person === owner ? [soldWorkspace] : []));
      // A bought workspace is one its buyer is a member of, so it is in this list as well.
      vi.spyOn(WorkspacePlanGrants.prototype, 'memberOfSoldBy').mockImplementation(async (_site: string, person: string) => (person === owner ? [soldWorkspace, invitedInto].filter(Boolean) : []));
      issue = vi.spyOn(WorkspaceConsoleHandoff.prototype, 'issue').mockResolvedValue('k');
      vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue('site-1' as any);
    };
    return { c, json, issued: () => issue.mock.calls[0]?.[0], run: async () => {
      mock();
      await c.workspaceConsole({ user: { id: '9' } }, { setHeader: () => undefined, json, status: () => ({ json }) });
      return json.mock.calls[0][0];
    }, stays: async () => {
      mock();
      await c.accountStays({ user: { id: '9' } }, { setHeader: () => undefined, json });
      return json.mock.calls[0][0].stays;
    }, open: async (user: any = { id: '9' }) => {
      mock();
      const redirect = vi.fn();
      await c.openWorkspaceConsole({ user }, { setHeader: () => undefined, redirect });
      return redirect.mock.calls[0];
    } };
  }
  afterEach(() => vi.restoreAllMocks());

  it('names the customers\' console with or without a workspace to open', async () => {
    expect(await answer('app.example.test', '').run()).toEqual({ url: '', console: 'https://app.example.test/', prove: false });
    const sold = await answer('app.example.test', 'ws-1').run();
    expect(sold.console).toBe('https://app.example.test/');
    expect(sold.url).toMatch(/^https:\/\/app\.example\.test\/.*workspace-console\/enter\?token=k$/);
  });

  it('says the account stays here only when nothing would send the person on, and makes no key to say it', async () => {
    const plain = answer('', '');
    expect(await plain.stays()).toBe(true);
    expect(await answer('app.example.test', '').stays()).toBe(false);
    expect(await answer('', 'ws-1').stays()).toBe(false);
    expect(await answer('', '', [], true, 'ws-invited').stays()).toBe(false);
    const accounts = [
      { id: 9, email: 'p@x.test', accountScope: 'site:site-1', account_scope: 'site:site-1' },
      { id: 2, email: 'p@x.test', accountScope: 'console', account_scope: 'console' },
    ];
    // Held by the console account with the same address: they are sent on whether or not the address is proved.
    expect(await answer('', 'ws-1', accounts).stays()).toBe(false);
    expect(await answer('', 'ws-1', accounts, false).stays()).toBe(false);
    expect(await answer('', '', accounts).stays()).toBe(true);
    const owed = answer('', '');
    owed.c.pendingWorkspaces = { offerFor: async () => ({ enabled: true }) };
    expect(await owed.stays()).toBe(false);
    expect(plain.issued()).toBeUndefined();
  });

  it("opens the workspace of the person's console account, signed in on the site with its site account", async () => {
    const accounts = [
      { id: 9, email: 'p@x.test', accountScope: 'site:site-1', account_scope: 'site:site-1' },
      { id: 2, email: 'p@x.test', accountScope: 'console', account_scope: 'console' },
    ];
    const run = answer('app.example.test', 'ws-1', accounts);
    expect((await run.run()).url).toMatch(/workspace-console\/enter\?token=k$/);
    expect(run.issued()).toBe('2');
  });

  it('never opens the console account for a site account whose address the person did not prove', async () => {
    const accounts = [
      { id: 9, email: 'p@x.test', accountScope: 'site:site-1', account_scope: 'site:site-1' },
      { id: 2, email: 'p@x.test', accountScope: 'console', account_scope: 'console' },
    ];
    const run = answer('app.example.test', 'ws-1', accounts, false);
    const result = await run.run();
    expect(result.url).toBe('');
    // Asked to sign in again, which proves the address, instead of being left at the console's sign-in.
    expect(result.prove).toBe(true);
    expect(run.issued()).toBeUndefined();
  });

  it('opens a workspace the person was invited into when they bought none', async () => {
    const run = answer('app.example.test', '', [], true, 'ws-invited');
    expect((await run.run()).url).toMatch(/workspace-console\/enter\?token=k$/);
    expect(WorkspaceConsoleHandoff.prototype.issue).toHaveBeenCalledWith('9', 'ws-invited', 'site-1', expect.any(Number), '');
  });

  it('goes straight into the console when the site link is followed', async () => {
    const [status, to] = await answer('app.example.test', 'ws-1').open();
    expect(status).toBe(302);
    expect(to).toMatch(/^https:\/\/app\.example\.test\/.*workspace-console\/enter\?token=k$/);
    // No workspace to open: the console's own address.
    expect(await answer('app.example.test', '').open()).toEqual([302, 'https://app.example.test/']);
    // A site with no customers' console opens the sold workspace on its own host.
    expect((await answer('', 'ws-1').open())[1]).toMatch(/^https:\/\/ws\.example\.test\//);
  });

  it('leaves to the account page whatever it still decides: a guest, an address to prove, no console at all', async () => {
    expect(await answer('app.example.test', 'ws-1').open(null)).toEqual([302, '/account']);
    expect(await answer('app.example.test', 'ws-1').open({ id: '9', isApiKey: true })).toEqual([302, '/account']);
    const accounts = [
      { id: 9, email: 'p@x.test', accountScope: 'site:site-1', account_scope: 'site:site-1' },
      { id: 2, email: 'p@x.test', accountScope: 'console', account_scope: 'console' },
    ];
    const unproved = answer('app.example.test', 'ws-1', accounts, false);
    expect(await unproved.open()).toEqual([302, '/account']);
    expect(unproved.issued()).toBeUndefined();
    expect(await answer('', '').open()).toEqual([302, '/account']);
  });

  it('names no console on a site without one', async () => {
    expect(await answer('', '').run()).toEqual({ url: '', console: '', prove: false });
    const sold = await answer('', 'ws-1').run();
    expect(sold.console).toBe('');
    expect(sold.url).toMatch(/^https:\/\/ws\.example\.test\//);
  });
});
