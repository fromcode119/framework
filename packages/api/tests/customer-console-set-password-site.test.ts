import { RequestContextUtils } from '@fromcode119/core';
import { SignInSite } from '@api/services/request/sign-in-site';

/**
 * A set-password link made on a customers' console is the selling site's: its people sign in there, and the
 * workspace has no address of its own. Before, the link was built in the workspace and failed for want of one.
 */
describe('SignInSite.run', () => {
  const db = { withTenant: vi.fn((_id: string, work: () => Promise<unknown>) => work()) } as any;
  afterEach(() => db.withTenant.mockClear());

  it("runs on the selling site's request and database scope on its customers' console", async () => {
    const req = { customerConsoleSite: { id: 'shop' } };
    const seen = await RequestContextUtils.storage.run({ tenantId: 'workspace-1', locale: 'bg' }, () =>
      SignInSite.run(req, db, async () => ({ tenantId: RequestContextUtils.getTenantId(), locale: RequestContextUtils.getLocale() })));
    expect(seen).toEqual({ tenantId: 'shop', locale: 'bg' });
    expect(db.withTenant).toHaveBeenCalledWith('shop', expect.any(Function));
  });

  it("stays on the request's own site anywhere else", async () => {
    const seen = await RequestContextUtils.storage.run({ tenantId: 'shop' }, () =>
      SignInSite.run({}, db, async () => RequestContextUtils.getTenantId()));
    expect(seen).toBe('shop');
    expect(db.withTenant).not.toHaveBeenCalled();
  });
});
