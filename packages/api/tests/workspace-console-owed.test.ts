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
  function answer(consoleHost: string, soldWorkspace: string) {
    const c: any = Object.create(AuthControllerConsoleHandoff.prototype);
    c.getRequestHostAndProto = () => ({ host: 'shop.example.test:443', proto: 'https' });
    c.settleOwedWorkspace = async () => false;
    c.db = { withPlatformAdmin: (fn: () => unknown) => fn() };
    const json = vi.fn();
    return { c, json, run: async () => {
      vi.spyOn(TenantResolverService.prototype, 'resolveById').mockImplementation(async (id: string) => (id === 'site-1' ? site(consoleHost) : { primaryHost: 'ws.example.test', customerConsoleHosts: () => [] }) as any);
      vi.spyOn(WorkspacePlanGrants.prototype, 'soldTo').mockResolvedValue(soldWorkspace ? [soldWorkspace] : []);
      vi.spyOn(WorkspaceConsoleHandoff.prototype, 'issue').mockResolvedValue('k');
      vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue('site-1' as any);
      await c.workspaceConsole({ user: { id: '9' } }, { setHeader: () => undefined, json, status: () => ({ json }) });
      return json.mock.calls[0][0];
    } };
  }
  afterEach(() => vi.restoreAllMocks());

  it('names the customers\' console with or without a workspace to open', async () => {
    expect(await answer('app.example.test', '').run()).toEqual({ url: '', console: 'https://app.example.test/' });
    const sold = await answer('app.example.test', 'ws-1').run();
    expect(sold.console).toBe('https://app.example.test/');
    expect(sold.url).toMatch(/^https:\/\/app\.example\.test\/.*workspace-console\/enter\?token=k$/);
  });

  it('names no console on a site without one', async () => {
    expect(await answer('', '').run()).toEqual({ url: '', console: '' });
    const sold = await answer('', 'ws-1').run();
    expect(sold.console).toBe('');
    expect(sold.url).toMatch(/^https:\/\/ws\.example\.test\//);
  });
});
