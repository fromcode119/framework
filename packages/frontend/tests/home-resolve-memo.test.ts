import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const config = { current: { contentRevision: 'r1', site: { id: 1 } } as Record<string, unknown> };
vi.mock('@/lib/frontend-config-cache', () => ({ FrontendConfigCache: { read: async () => config.current } }));

const { RequestScope } = await import('@/lib/request-scope');
const { SiteRevisionMemo } = await import('@/lib/site-revision-memo');
const { ServerApiUtils } = await import('@/lib/server-api/server-api');
const { HomePageResolver } = await import('@/app/home-page-resolver');

/**
 * The home page is resolved through the same revision-keyed memo as every other path: it was fetched
 * from the api on every request, and again by every content page's canonical-path check.
 */
describe('the home document is resolved once per content revision', () => {
  beforeEach(() => {
    SiteRevisionMemo.reset();
    config.current = { contentRevision: 'r1', site: { id: 1 } };
  });
  afterEach(() => vi.restoreAllMocks());

  const answer = () => new Response(JSON.stringify({ type: 'pages', plugin: 'cms', doc: { id: 1, slug: 'home', title: 'Home' } }));

  it('asks the api once for two anonymous requests, and again after the revision moves', async () => {
    const asked = vi.spyOn(ServerApiUtils, 'serverFetchResponseOutcome').mockImplementation(async () => ({ value: answer(), valueOrThrow: () => answer() }) as never);
    const read = () => RequestScope.run(async () => HomePageResolver.resolveBySlugResult('/', 'en', ''), { shareKey: 'https://a' });
    expect((await read())?.doc).toMatchObject({ id: 1 });
    await read();
    expect(asked).toHaveBeenCalledTimes(1);
    config.current = { contentRevision: 'r2', site: { id: 1 } };
    await read();
    expect(asked).toHaveBeenCalledTimes(2);
  });

  it('never shares an answer with a request that carries a session', async () => {
    const asked = vi.spyOn(ServerApiUtils, 'serverFetchResponseOutcome').mockImplementation(async () => ({ value: answer(), valueOrThrow: () => answer() }) as never);
    const read = () => RequestScope.run(async () => HomePageResolver.resolveBySlugResult('/', 'en', ''));
    await read();
    await read();
    expect(asked).toHaveBeenCalledTimes(2);
  });
});
