import { describe, expect, it } from 'vitest';
import { AuthRequestGate } from '@auth/auth-request-gate';
import { AuthTokenService } from '@auth/auth-token-service';

/**
 * A session minted in one site is refused in another. A plugin's own page is the exception, and a narrow
 * one: the resolver has checked this account's membership of the page's site, and only its roles there count.
 */
describe('a session on a plugin page of another site', () => {
  const tokens = new AuthTokenService('test-secret-of-sufficient-length-0123456789', () => null as any);
  const run = async (claims: Record<string, unknown>, pluginPageSession?: { userId: string; tenantId: string }) => {
    const { tenantId, ...user } = claims;
    const token = await tokens.generateToken(user as any, { tenantId: tenantId as string | undefined });
    const gate = new AuthRequestGate(
      { debug() {}, warn() {}, info() {}, error() {} },
      (value, expected) => tokens.verifyToken(value, expected),
      async (account) => ({ ...account, roles: ['cashier'] }),
      () => null,
      () => null,
    );
    const req: any = { tenantId: 'shop', pluginPageSession, url: '/x', headers: { cookie: `fc_token=${token}`, 'x-framework-client': 'admin-ui' } };
    await gate.middleware()(req, {}, () => undefined);
    return req.user;
  };
  const account = { id: '7', email: 'a@b.c', roles: ['admin'], permissions: ['*'], siteAdmin: true, tenantId: 'second' };

  it('is refused without the resolver vouching for it', async () => {
    expect(await run(account)).toBeUndefined();
  });

  it("acts with the account's roles on the page's site and none of the other site's rights", async () => {
    const user = await run(account, { userId: '7', tenantId: 'second' });
    expect(user).toMatchObject({ id: '7', roles: ['cashier'], tenantId: 'shop' });
    expect(user.permissions).toBeUndefined();
    expect(user.siteAdmin).toBeUndefined();
  });

  it('is refused for any other account, and for a session of any other site', async () => {
    expect(await run(account, { userId: '8', tenantId: 'second' })).toBeUndefined();
    expect(await run(account, { userId: '7', tenantId: 'third' })).toBeUndefined();
  });
});
