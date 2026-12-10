import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DocumentNotFound, DocumentPlanAnswer, DocumentRedirect, DocumentResponseHeaders, DocumentRoute, ForwardedVisitor, HttpApiTransport,
  IDocumentCopy, IDocumentPlan, ProxyDecision, RequestScope, ServerApiHost, StorefrontDocumentPlanning, StorefrontDocumentProxyRules, StorefrontDocumentRouting,
} from '../src';

/** The plan the api answers for the native front: a document only, without the storefront build's assets. */
describe('StorefrontDocumentPlanning', () => {
  const copy: IDocumentCopy = { t: () => '' };
  const visitor = (path: string, headers: Record<string, string> = { host: 'shop.test' }) => ForwardedVisitor.of(path, headers)!;
  const plan = { status: 200, locale: 'en', runtimeScriptPath: '/fc-runtime/a.js', layoutInlineCss: 'body{}', inlineScripts: { colorScheme: '', earlyInteraction: '', runtimeBoot: '' }, bannerCss: 'b' } as unknown as IDocumentPlan;
  const page = DocumentRoute.document({ status: 200 } as never);

  beforeAll(() => {
    ServerApiHost.configure({ transport: new HttpApiTransport('http://api'), context: { cookie: async () => '', header: async () => '' }, isControlFlow: () => false });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('plans a document with the site headers and the proxy policy, and leaves the build assets out', async () => {
    vi.spyOn(StorefrontDocumentProxyRules, 'decide').mockResolvedValue(ProxyDecision.rewrite('/fc-document/shop/a%20b', "default-src 'self'"));
    const routed = vi.spyOn(StorefrontDocumentRouting, 'decide').mockResolvedValue(page);
    vi.spyOn(DocumentPlanAnswer, 'of').mockResolvedValue({ plan, render: null });
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({ 'strict-transport-security': 'max-age=60' });
    const planned = await StorefrontDocumentPlanning.plan(visitor('/shop/a%20b?x=1', { host: 'shop.test', 'x-forwarded-proto': 'https' }), copy);
    expect(planned?.answer).toEqual({ plan: { status: 200, locale: 'en' }, render: null });
    expect(planned?.headers).toEqual({ 'strict-transport-security': 'max-age=60', 'content-security-policy': "default-src 'self'" });
    const request = routed.mock.calls[0][0];
    expect([request.segments, request.pathname, request.search, request.origin, request.searchParams]).toEqual([['shop', 'a b'], '/shop/a b', '?x=1', 'https://shop.test', { x: '1' }]);
  });

  it('reads the visitor inside the plan, and only there', async () => {
    vi.spyOn(StorefrontDocumentProxyRules, 'decide').mockResolvedValue(ProxyDecision.rewrite('/fc-document', null));
    let seen = '';
    vi.spyOn(StorefrontDocumentRouting, 'decide').mockImplementation(async () => { seen = await RequestScope.context()!.cookie('a'); return page; });
    vi.spyOn(DocumentPlanAnswer, 'of').mockResolvedValue({ plan, render: null });
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({});
    await StorefrontDocumentPlanning.plan(visitor('/', { host: 'shop.test', cookie: 'a=x%20y; b=2' }), copy);
    expect(seen).toBe('x y');
  });

  it('declines everything that is not a document to draw', async () => {
    const decide = vi.spyOn(StorefrontDocumentProxyRules, 'decide');
    expect(await StorefrontDocumentPlanning.plan(visitor('/api/v1/x'), copy)).toBeNull();
    expect(await StorefrontDocumentPlanning.plan(visitor('/logo.png'), copy)).toBeNull();
    expect(await StorefrontDocumentPlanning.plan(visitor('/shop/'), copy)).toBeNull();
    expect(decide).not.toHaveBeenCalled();
    decide.mockResolvedValueOnce(ProxyDecision.redirect('/circle'));
    expect(await StorefrontDocumentPlanning.plan(visitor('/cart'), copy)).toBeNull();
    decide.mockResolvedValueOnce(ProxyDecision.respond(new Response('Bad Request', { status: 400 })));
    expect(await StorefrontDocumentPlanning.plan(visitor('/%%x'), copy)).toBeNull();
    decide.mockResolvedValueOnce(ProxyDecision.next());
    expect(await StorefrontDocumentPlanning.plan(visitor('/register'), copy)).toBeNull();
    decide.mockResolvedValue(ProxyDecision.rewrite('/fc-document/x', null));
    const routed = vi.spyOn(StorefrontDocumentRouting, 'decide').mockResolvedValueOnce(DocumentRoute.holding());
    expect(await StorefrontDocumentPlanning.plan(visitor('/x'), copy)).toBeNull();
    routed.mockRejectedValueOnce(new DocumentRedirect('/y', true));
    expect(await StorefrontDocumentPlanning.plan(visitor('/x'), copy)).toBeNull();
    routed.mockRejectedValueOnce(new DocumentNotFound());
    expect(await StorefrontDocumentPlanning.plan(visitor('/x'), copy)).toBeNull();
    routed.mockRejectedValueOnce(new Error('api down'));
    await expect(StorefrontDocumentPlanning.plan(visitor('/x'), copy)).rejects.toThrow('api down');
  });

  it('takes only a path, and only text headers', () => {
    expect(ForwardedVisitor.of('shop', {})).toBeNull();
    expect(ForwardedVisitor.of('//evil.test/x', {})).toBeNull();
    expect(ForwardedVisitor.of(7, {})).toBeNull();
    expect(ForwardedVisitor.of('/x', { host: 'bad host name' })).toBeNull();
    const read = ForwardedVisitor.of('/x', { Host: 'shop.test', Cookie: 'a=1; a=2', n: 5 })!;
    expect([read.url.href, read.cookie('a'), read.cookie('b'), read.header('n'), read.header('HOST')]).toEqual(['http://shop.test/x', '1', null, '', 'shop.test']);
  });
});
