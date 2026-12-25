import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers()) }));
vi.mock('../../document-plan/src/resolution/frontend-config-cache', () => ({ FrontendConfigCache: { read: async () => ({ contentRevision: 'r1' }) } }));

const { DynamicPageResolver, ServerFetchOutcome, RequestScope, SiteRevisionMemo, ServerApi, ServerApiHost } = await import('@fromcode119/document-plan');
const { CookieConstants, LocaleUrlStrategy } = await import('@fromcode119/core/client');

/** Customers open their account pages signed in, where a lookup used to be made again for every one of them. */
describe('an account path is looked up once for the site', () => {
  beforeEach(() => SiteRevisionMemo.reset());
  afterEach(() => vi.restoreAllMocks());

  const signedIn = <T>(who: string, work: () => Promise<T>) => RequestScope.run(work, {
    siteKey: 'https://shop',
    context: { header: async () => '', cookie: async (name: string) => (name === CookieConstants.AUTH_TOKEN ? who : '') } as any,
  });
  const lookup = (slug: string, search: Record<string, string> = {}) => DynamicPageResolver.resolveDocWithPermalinkFallbackResult(slug, search, 'bg', LocaleUrlStrategy.QUERY);
  const answering = (status: number, body: unknown = {}) => {
    const askedAs: string[] = [];
    const fetch = vi.spyOn(ServerApi, 'serverFetchResponseOutcome').mockImplementation(async () => {
      askedAs.push((await ServerApiHost.context().cookie(CookieConstants.AUTH_TOKEN)) || 'nobody');
      return ServerFetchOutcome.resolved<Response>(new Response(JSON.stringify(body), { status }));
    });
    return { fetch, askedAs };
  };

  it('shares "nothing published here", asked as nobody', async () => {
    const { askedAs } = answering(404);
    await signedIn('ana', () => lookup('account/orders'));
    await signedIn('boris', () => lookup('account/orders'));
    expect(askedAs).toEqual(['nobody', 'nobody']); // the section and the account page, once each
  });

  it('reads a page the site does have there as each visitor', async () => {
    const { askedAs } = answering(200, { type: 'pages', plugin: 'cms', doc: { slug: 'account', title: 'Account' } });
    await signedIn('ana', () => lookup('account'));
    await signedIn('boris', () => lookup('account'));
    expect(askedAs).toEqual(['nobody', 'ana', 'boris']);
  });

  it('asks as the visitor for a preview and for every other path', async () => {
    const { askedAs } = answering(404);
    await signedIn('ana', () => lookup('account', { preview: '1' }));
    await signedIn('ana', () => lookup('about'));
    expect(askedAs).toEqual(['ana', 'ana']);
  });
});
