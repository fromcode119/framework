import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestContextUtils, ShownSites, SiteBaseUrl } from '@fromcode119/core';
import { AuthControllerSsoOauth } from '@api/controllers/auth/auth-controller-sso-oauth';
import { SsoOauthClientFactory } from '@api/controllers/auth/sso/sso-oauth-client-factory';

/** A site under a path of another site's address signs in through the callback that address has registered. */
class ShownSignIn {
  static controller(): any { // eslint-disable-line @typescript-eslint/no-explicit-any
    const self = new AuthControllerSsoOauth({ db: {}, hooks: {}, writeLog: vi.fn() } as any, { generateGrantToken: async () => 'grant' } as any) as any; // eslint-disable-line @typescript-eslint/no-explicit-any
    vi.spyOn(self, 'getSettingBoolean').mockResolvedValue(true);
    vi.spyOn(self, 'getFrontendBaseUrl').mockResolvedValue('https://example.com/de');
    vi.spyOn(ShownSites.prototype, 'addressOf').mockResolvedValue({ path: '/de', shows: [] });
    vi.spyOn(ShownSites.prototype, 'ownerOf').mockResolvedValue({ id: 'main' } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    vi.spyOn(ShownSites.prototype, 'at').mockImplementation(async (owner, path) => (owner === 'main' && path === '/de' ? { id: 'de' } as any : null)); // eslint-disable-line @typescript-eslint/no-explicit-any
    vi.spyOn(SiteBaseUrl, 'forSite').mockImplementation(async (id) => (id === 'main' ? 'https://example.com' : 'https://example.com/de'));
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue({
      returnsOnApiHost: false, authorizationUrl: (redirect: string, state: string) => `https://provider.example/?r=${redirect}&s=${state}`,
    } as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    return self;
  }

  static async send(tenantId: string, method: 'ssoStart' | 'ssoCallback', query: Record<string, string>, search = ''): Promise<unknown[]> {
    const self = ShownSignIn.controller();
    const res = { cookie: vi.fn(), clearCookie: vi.fn(), redirect: vi.fn() };
    const req = { params: { provider: 'google' }, query, cookies: {}, headers: { host: 'example.com' }, get: () => 'example.com', originalUrl: `/api/auth/sso/google/callback${search}`, method: 'GET', secure: true };
    await RequestContextUtils.storage.run({ tenantId }, () => self[method](req, res));
    return res.redirect.mock.calls[0];
  }
}

afterEach(() => vi.restoreAllMocks());

describe('sign-in on a site under another site\'s address', () => {
  it('sends the provider the owner\'s callback and marks the state with its own path', async () => {
    const url = new URL(String((await ShownSignIn.send('de', 'ssoStart', {}))[1]));
    expect(url.searchParams.get('r')).toBe('https://example.com/api/auth/sso/google/callback');
    expect(url.searchParams.get('s')).toMatch(/^[\w-]{32}\.de$/);
  });

  it('passes the answer on to that site unchanged, keeping a posted form', async () => {
    expect(await ShownSignIn.send('main', 'ssoCallback', { code: 'c', state: 'abc.de' }, '?code=c&state=abc.de'))
      .toEqual([307, 'https://example.com/de/api/auth/sso/google/callback?code=c&state=abc.de']);
  });

  it('refuses an answer marked for a site nobody shows there', async () => {
    const [status, to] = await ShownSignIn.send('main', 'ssoCallback', { code: 'c', state: 'abc.evil' }, '?code=c&state=abc.evil');
    expect([status, String(to)]).toEqual([302, expect.stringContaining('ssoError=')]);
  });
});
