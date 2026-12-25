import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountPageForesight, AccountPagePrefetcher, AccountRouteGuard, FrontendConfigCache, ImpersonalVisitor, RequestScope, ServerApi, SiteRevisionMemo, ThemeDataPrefetcher } from '@fromcode119/document-plan';
import { CookieConstants } from '@fromcode119/core/client';
import '@/lib/server-api/server-api';

/** Whose data may be on a page, and what may be kept for the next visitor. */
describe('AccountPagePrefetcher', () => {
  afterEach(() => vi.restoreAllMocks());

  const api = (stays: boolean) => {
    vi.spyOn(FrontendConfigCache, 'read').mockResolvedValue({ plugins: [] } as never);
    return vi.spyOn(ServerApi, 'serverFetchJson').mockImplementation(async (path: string) => (path.includes('workspace-console') ? { stays } : { enabled: true }) as never);
  };

  it('puts nothing on a page whose session the guard did not confirm', async () => {
    const asked = api(true);
    expect(await RequestScope.run(() => AccountPagePrefetcher.read('en'))).toEqual({});
    expect(asked).not.toHaveBeenCalled();
  });

  it('carries the confirmed person on their own request only', async () => {
    api(true);
    const own = await RequestScope.run(async () => {
      AccountPagePrefetcher.opened('/account/security', { id: 1 });
      return AccountPagePrefetcher.read('en');
    });
    expect(own['account:session']).toEqual({ person: { id: 1 } });
    expect(own['account:two-factor']).toEqual({ query: '', data: { enabled: true } });
    expect(await RequestScope.run(() => AccountPagePrefetcher.read('en'))).toEqual({});
  });

  it('asks ahead of the guard only for a request with a session, and shows nothing before the guard confirms it', async () => {
    const asked = api(true);
    const context = (cookie: string) => ({ cookie: async () => cookie, header: async () => '' });
    await RequestScope.run(() => AccountPagePrefetcher.ahead('/account/security', 'en'), { context: context('') });
    expect(asked).not.toHaveBeenCalled();
    await RequestScope.run(async () => {
      await AccountPagePrefetcher.ahead('/account/security', 'en');
      const calls = asked.mock.calls.length;
      expect(calls).toBeGreaterThan(0);
      expect(await AccountPagePrefetcher.read('en')).toEqual({});
      AccountPagePrefetcher.opened('/account/security', { id: 1 });
      expect((await AccountPagePrefetcher.read('en'))['account:session']).toEqual({ person: { id: 1 } });
      expect(asked).toHaveBeenCalledTimes(calls);
    }, { context: context('x') });
  });

  it('confirms the session once, with the request, and a refused one still sends the visitor to sign in', async () => {
    api(true);
    vi.spyOn(AccountPageForesight, 'address').mockResolvedValue({ path: '/account', locale: 'en' } as never);
    const probe = vi.spyOn(ServerApi, 'serverFetchResponseOutcome').mockImplementation(async () => ({ isUnreachable: false, value: Response.json({ person: { id: 1 } }) }) as never);
    const context = { cookie: async () => 'x', header: async () => '' };
    await RequestScope.run(async () => {
      await AccountPagePrefetcher.foresee('/account', '');
      expect(probe).toHaveBeenCalledTimes(1);
      await AccountRouteGuard.enforce('/account', '/account');
      expect((await AccountPagePrefetcher.read('en'))['account:session']).toEqual({ person: { id: 1 } });
    }, { context });
    expect(probe).toHaveBeenCalledTimes(1);
    probe.mockImplementation(async () => ({ isUnreachable: false, value: new Response(null, { status: 401 }) }) as never);
    await RequestScope.run(async () => {
      await AccountPagePrefetcher.foresee('/account', '');
      await expect(AccountRouteGuard.enforce('/account', '/account')).rejects.toThrow();
      expect(await AccountPagePrefetcher.read('en')).toEqual({});
    }, { context });
  });

  it('asks at once for the records the site named last, and uses only what its settings name now', async () => {
    api(true);
    const plugin = (path: string) => ({ plugins: [{ slug: 'shop', ui: { pagePrefetch: [{ key: 'rows', account: ['overview'], path }] } }] });
    let settings = (_: unknown): void => undefined;
    const config = vi.spyOn(FrontendConfigCache, 'read').mockImplementation(() => new Promise((resolve) => { settings = resolve as never; }));
    const asked: string[] = [];
    vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockImplementation(async (url: string) => { asked.push(url.split('/').pop() as string); return url.split('/').pop(); });
    const open = async (siteKey: string, path: string, before: string[]) => {
      asked.length = 0;
      return RequestScope.run(async () => {
        AccountPagePrefetcher.opened('/account', { id: 1 });
        const page = AccountPagePrefetcher.read('en');
        await vi.waitFor(() => expect(config).toHaveBeenCalled());
        config.mockClear();
        expect(asked).toEqual(before);
        settings(plugin(path));
        return (await page)['shop:rows'];
      }, { siteKey });
    };
    expect(await open('https://a', 'old', [])).toEqual({ query: '', data: 'old' });
    expect(await open('https://a', 'old', ['old'])).toEqual({ query: '', data: 'old' });
    expect(asked).toEqual(['old']);
    expect(await open('https://a', 'new', ['old'])).toEqual({ query: '', data: 'new' });
    // Another site's list says nothing about this one's.
    expect(await open('https://b', 'new', [])).toEqual({ query: '', data: 'new' });
  });

  it('starts an address it has seen on this site with the request, for a visitor of the same language only', async () => {
    AccountPageForesight.reset();
    const asked = api(true);
    const visitor = (session: string, language: string) => ({ cookie: async (name: string) => (name === CookieConstants.LOCALE ? '' : session), header: async () => language });
    const seen = async (siteKey: string, context: ReturnType<typeof visitor>, pathname = '/bg/account/security') => {
      asked.mockClear();
      await RequestScope.run(() => AccountPagePrefetcher.foresee(pathname, ''), { siteKey, context });
      return asked.mock.calls.length > 0;
    };
    expect(await seen('https://a', visitor('x', 'bg'))).toBe(false);
    await RequestScope.run(() => AccountPageForesight.learnAddress('/bg/account/security', '', '/account/security', 'bg'), { siteKey: 'https://a', context: visitor('x', 'bg') });
    expect(await seen('https://a', visitor('x', 'bg'))).toBe(true);
    expect(await seen('https://a', visitor('', 'bg'))).toBe(false);
    expect(await seen('https://a', visitor('x', 'en'))).toBe(false);
    expect(await seen('https://a', visitor('x', 'bg'), '/bg/account')).toBe(false);
    expect(await seen('https://b', visitor('x', 'bg'))).toBe(false);
  });

  it('leaves the page empty when the account lives in a console', async () => {
    api(false);
    expect(await RequestScope.run(async () => {
      AccountPagePrefetcher.opened('/account', { id: 1 });
      return AccountPagePrefetcher.read('en');
    })).toEqual({});
  });
});

describe('site-wide payloads of a signed-in visitor', () => {
  const visitor = { cookie: async (name: string) => `${name}-value`, header: async (name: string) => `${name}-header` };
  const asked = async (siteWide: boolean, options: { siteKey?: string }) => {
    SiteRevisionMemo.reset();
    vi.spyOn(FrontendConfigCache, 'read').mockResolvedValue({ contentRevision: 'r1' } as never);
    const tokens: string[] = [];
    const read = SiteRevisionMemo.memo(async () => { tokens.push(await RequestScope.context()!.cookie(CookieConstants.CLIENT_AUTH_TOKEN)); return 'x'; }, undefined, '', siteWide);
    for (let i = 0; i < 2; i++) await RequestScope.run(() => read(), { ...options, context: visitor });
    return tokens;
  };
  afterEach(() => vi.restoreAllMocks());

  it('are asked for without the session, once', async () => {
    expect(await asked(true, { siteKey: 'https://a' })).toEqual(['']);
  });

  it('are asked for as the visitor when there is nothing to share, as on a preview of an unpublished site', async () => {
    const own = `${CookieConstants.CLIENT_AUTH_TOKEN}-value`;
    expect(await asked(true, {})).toEqual([own, own]);
  });

  it('are the only thing shared: every other payload is asked for again with the session', async () => {
    const own = `${CookieConstants.CLIENT_AUTH_TOKEN}-value`;
    expect(await asked(false, { siteKey: 'https://a' })).toEqual([own, own]);
  });

  it('keep what is not personal of the request', async () => {
    const nobody = ImpersonalVisitor.of(visitor);
    expect(await nobody.cookie(CookieConstants.SITE_PREVIEW)).toBe('');
    expect(await nobody.header('Cookie')).toBe('');
    expect(await nobody.header('host')).toBe('host-header');
  });
});
