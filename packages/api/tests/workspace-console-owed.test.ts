import { AuthControllerConsoleHandoff } from '@api/controllers/auth/auth-controller-console-handoff';

/**
 * An existing account that signed up before the site sold workspaces gets its workspace when it opens the
 * console, once, and only when it is a account that administers nothing, with a proved email.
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

  it('leaves staff, unverified accounts and sites that sell none alone', async () => {
    for (const [user, offered, verified] of [
      [{ id: 9, email: 'a@b.test', roles: ['admin'] }, true, true],
      [{ id: 9, email: 'a@b.test', roles: ['customer'] }, true, false],
      [{ id: 9, email: 'a@b.test', roles: ['customer'] }, false, true],
    ] as const) {
      const { c, owed } = controller(user, offered, verified);
      expect(await call(c)).toBe(false);
      expect(owed.settle).not.toHaveBeenCalled();
    }
  });
});
