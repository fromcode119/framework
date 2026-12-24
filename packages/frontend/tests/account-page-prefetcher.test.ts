import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountPagePrefetcher, FrontendConfigCache, ImpersonalVisitor, RequestScope, ServerApi, SiteRevisionMemo } from '@fromcode119/document-plan';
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
