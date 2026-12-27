import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CookieConstants } from '@fromcode119/core/client';
import {
  DocumentCacheKey, DocumentFormat, DocumentNotFound, FrontendConfigCache, DocumentPlanAnswer, DocumentRedirect, DocumentResponseHeaders, DocumentRoute, ForwardedVisitor, HttpApiTransport,
  IDocumentCopy, IDocumentPlan, ProxyDecision, PublicRouteProxy, RequestScope, RobotsFile, ServerApiHost, SiteIconFile, StorefrontDocumentPlanning, StorefrontDocumentProxyRules, StorefrontDocumentRouting,
  StorefrontOwnFiles,
} from '../src';

/** The plan the api answers for the native front: a document only, without the storefront build's assets. */
describe('StorefrontDocumentPlanning', () => {
  const copy: IDocumentCopy = { t: () => '' };
  const visitor = (path: string, headers: Record<string, string> = { host: 'shop.test' }) => ForwardedVisitor.of(path, headers)!;
  const plan = { status: 200, locale: 'en', runtimeScriptPath: '/fc-runtime/a.js', layoutInlineCss: 'body{}', inlineScripts: { colorScheme: '', session: '', earlyInteraction: '', runtimeBoot: '' }, bannerCss: 'b' } as unknown as IDocumentPlan;
  const page = DocumentRoute.document({ status: 200 } as never);

  beforeAll(() => {
    ServerApiHost.configure({ transport: new HttpApiTransport('http://api'), context: { cookie: async () => '', header: async () => '' }, isControlFlow: () => false });
  });
  // Which format a request gets is `DocumentFormat`'s own test; here every request is a browser's.
  beforeEach(() => { vi.spyOn(DocumentFormat, 'markdown').mockResolvedValue(false); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('plans a document with the site headers and the proxy policy, and leaves the build assets out', async () => {
    vi.spyOn(StorefrontDocumentProxyRules, 'decide').mockResolvedValue(ProxyDecision.rewrite('/fc-document/shop/a%20b', "default-src 'self'"));
    const routed = vi.spyOn(StorefrontDocumentRouting, 'decide').mockResolvedValue(page);
    vi.spyOn(DocumentPlanAnswer, 'of').mockResolvedValue({ plan, render: null });
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({ 'strict-transport-security': 'max-age=60' });
    const planned = (await StorefrontDocumentPlanning.plan(visitor('/shop/a%20b?x=1', { host: 'shop.test', 'x-forwarded-proto': 'https' }), copy))?.document;
    expect(planned?.answer).toEqual({ plan: { status: 200, locale: 'en' }, render: null });
    expect(planned?.headers).toEqual({ 'strict-transport-security': 'max-age=60', 'content-security-policy': "default-src 'self'" });
    expect(planned?.markdown).toBe(false);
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

  it('says a page no copy may serve is certain before its plan is gathered, and only a 200 page', async () => {
    const decide = vi.spyOn(StorefrontDocumentProxyRules, 'decide').mockResolvedValue(ProxyDecision.rewrite('/fc-document/account', "default-src 'self'"));
    const routed = vi.spyOn(StorefrontDocumentRouting, 'decide').mockResolvedValue(page);
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({ 'x-a': 'b' });
    let gathered = () => {};
    vi.spyOn(DocumentPlanAnswer, 'of').mockImplementation(() => new Promise((resolve) => { gathered = () => resolve({ plan, render: null }); }));
    const told: Array<Record<string, string>> = [];
    const ask = (known = 'fc_token=x') => StorefrontDocumentPlanning.keyOrPlan(visitor('/account', { host: 'shop.test', cookie: known }), copy, (headers) => { told.push(headers); });
    const settled = () => new Promise((resolve) => { setTimeout(resolve, 5); });

    const asked = ask();
    await settled();
    expect(told).toEqual([{ 'x-a': 'b', 'content-security-policy': "default-src 'self'" }]);
    gathered();
    expect((await asked)?.document).toBeDefined();

    // Not a page that is missing, one that sends the visitor on, one that leaves as Markdown, or one of a closed site.
    routed.mockResolvedValueOnce(DocumentRoute.document({ status: 404 } as never));
    const missing = ask();
    await settled();
    gathered();
    await missing;
    routed.mockRejectedValueOnce(new DocumentRedirect('/login', false));
    expect((await ask())?.answer?.status).toBe(307);
    vi.spyOn(DocumentFormat, 'markdown').mockResolvedValueOnce(true);
    const markdown = ask();
    await settled();
    gathered();
    await markdown;
    decide.mockResolvedValueOnce(ProxyDecision.respond(new Response('closed', { status: 503 })));
    expect((await ask())?.answer?.status).toBe(503);
    expect(told).toHaveLength(1);
  });

  it('declines only the site api and a trailing slash', async () => {
    const decide = vi.spyOn(StorefrontDocumentProxyRules, 'decide');
    expect(await StorefrontDocumentPlanning.plan(visitor('/api/v1/x'), copy)).toBeNull();
    expect(await StorefrontDocumentPlanning.key(visitor('/api'))).toBeNull();
    expect(await StorefrontDocumentPlanning.plan(visitor('/shop/'), copy)).toBeNull();
    expect(decide).not.toHaveBeenCalled();
  });

  it('draws the not-found page at an address the storefront has no route for, and the document route at its own address', async () => {
    const decide = vi.spyOn(StorefrontDocumentProxyRules, 'decide');
    const notFound = vi.spyOn(StorefrontDocumentRouting, 'notFound').mockResolvedValue(page);
    const routed = vi.spyOn(StorefrontDocumentRouting, 'decide').mockResolvedValue(page);
    vi.spyOn(DocumentPlanAnswer, 'of').mockResolvedValue({ plan, render: null });
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({});
    for (const path of ['/index.html', '/_next/static/x.js', '/internal/status', '/fc-runtime/gone.js']) {
      expect((await StorefrontDocumentPlanning.plan(visitor(path), copy))?.document?.headers, path).toEqual({});
    }
    expect(notFound.mock.calls.map(([request]) => request.pathname)).toEqual(['/index.html', '/_next/static/x.js', '/internal/status', '/fc-runtime/gone.js']);
    decide.mockResolvedValueOnce(ProxyDecision.next());
    await StorefrontDocumentPlanning.plan(visitor('/contact'), copy);
    expect(notFound).toHaveBeenCalledTimes(5);
    // A file name the rules run for and pass on is the storefront's own file route's, not its not-found page.
    const file = vi.spyOn(StorefrontOwnFiles, 'answer').mockResolvedValue({ status: 404, headers: { 'content-type': 'text/plain' }, body: 'Not Found', ownHeadersWin: false });
    decide.mockResolvedValueOnce(ProxyDecision.next());
    expect((await StorefrontDocumentPlanning.plan(visitor('/a/b/catalogue.csv'), copy))?.answer?.status).toBe(404);
    expect(file).toHaveBeenCalledWith('/a/b/catalogue.csv');
    expect(notFound).toHaveBeenCalledTimes(5);
    file.mockRestore();
    expect((await StorefrontDocumentPlanning.plan(visitor('/fc-document/shop/a%20b'), copy))?.document?.headers).toEqual({});
    expect(routed.mock.calls[0][0].segments).toEqual(['shop', 'a b']);
    expect(notFound).toHaveBeenCalledTimes(5);
    const keyed = (await StorefrontDocumentPlanning.key(visitor('/index.html')))?.document;
    expect(keyed !== undefined && 'cacheKey' in keyed).toBe(true);
    // `/index.html` names a type the rules still run for (they pass it on); `/contact` they passed on too.
    expect(decide.mock.calls.map(([request]) => request.pathname)).toEqual(['/index.html', '/contact', '/a/b/catalogue.csv', '/index.html']);
  });

  const text = (answer: { body: string } | undefined) => answer?.body;

  it('answers what the proxy rules answer themselves, as they answer it', async () => {
    const decide = vi.spyOn(StorefrontDocumentProxyRules, 'decide');
    decide.mockResolvedValueOnce(ProxyDecision.redirect('https://shop.test/circle?from=%2Fcart'));
    const redirect = (await StorefrontDocumentPlanning.plan(visitor('/cart'), copy))?.answer;
    expect(redirect).toMatchObject({ status: 307, headers: { location: '/circle?from=%2Fcart', 'cache-control': 'no-store' }, ownHeadersWin: true });
    expect(text(redirect)).toBe('/circle?from=%2Fcart');
    decide.mockResolvedValueOnce(ProxyDecision.respond(new Response('Bad Request', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })));
    const bad = (await StorefrontDocumentPlanning.key(visitor('/%%x')))?.answer;
    expect([bad?.status, bad?.headers, text(bad), bad?.ownHeadersWin]).toEqual([400, { 'content-type': 'text/plain; charset=utf-8' }, 'Bad Request', true]);
  });

  it('answers a redirect, a miss and the holding page as the document route answers them', async () => {
    vi.spyOn(StorefrontDocumentProxyRules, 'decide').mockResolvedValue(ProxyDecision.rewrite('/fc-document/x', "default-src 'self'"));
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({ 'strict-transport-security': 'max-age=60' });
    const routed = vi.spyOn(StorefrontDocumentRouting, 'decide');
    routed.mockRejectedValueOnce(new DocumentRedirect('/y', true));
    expect((await StorefrontDocumentPlanning.plan(visitor('/x'), copy))?.answer).toEqual({ status: 308, headers: { location: '/y', 'content-security-policy': "default-src 'self'" }, body: '', ownHeadersWin: false });
    routed.mockRejectedValueOnce(new DocumentRedirect('https://elsewhere.test/', false));
    expect((await StorefrontDocumentPlanning.plan(visitor('/x'), copy))?.answer?.status).toBe(307);
    routed.mockRejectedValueOnce(new DocumentNotFound());
    const missing = (await StorefrontDocumentPlanning.plan(visitor('/x'), copy))?.answer;
    expect([missing?.status, missing?.headers['content-type'], text(missing), missing?.headers['strict-transport-security']]).toEqual([404, 'text/plain; charset=utf-8', 'Not Found', undefined]);
    routed.mockResolvedValueOnce(DocumentRoute.holding());
    const holding = (await StorefrontDocumentPlanning.plan(visitor('/x'), copy))?.answer;
    expect(holding).toMatchObject({ status: 503, ownHeadersWin: false, headers: { 'cache-control': 'no-store', 'retry-after': '3600', 'strict-transport-security': 'max-age=60', 'content-security-policy': "default-src 'self'", 'x-fc-document-cache': 'bypass' } });
    expect(text(holding)).toContain('This site is not published yet.');
    routed.mockRejectedValueOnce(new Error('api down'));
    await expect(StorefrontDocumentPlanning.plan(visitor('/x'), copy)).rejects.toThrow('api down');
  });

  it('keys a document without resolving it, and keys nothing personal', async () => {
    vi.spyOn(StorefrontDocumentProxyRules, 'decide').mockResolvedValue(ProxyDecision.rewrite('/fc-document/shop', "default-src 'self'"));
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({ 'x-frame-options': 'DENY' });
    vi.spyOn(FrontendConfigCache, 'read').mockResolvedValue({ contentRevision: 'r1' });
    const routed = vi.spyOn(StorefrontDocumentRouting, 'decide');
    const keyed = (await StorefrontDocumentPlanning.key(visitor('/shop?lang=bg', { host: 'shop.test', 'accept-encoding': 'gzip', cookie: 'fc_locale=bg' })))?.document;
    expect(keyed?.headers).toEqual({ 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'self'" });
    expect(keyed?.markdown).toBe(false);
    expect(keyed?.cacheKey).toBe(DocumentCacheKey.key({ origin: 'http://shop.test', pathname: '/shop', searchParams: new URLSearchParams('lang=bg'), locale: 'bg', encoding: 'gzip', frontend: { contentRevision: 'r1' } }));
    const plain = (await StorefrontDocumentPlanning.key(visitor('/shop')))?.document?.cacheKey;
    expect(plain).toBeTruthy();
    expect((await StorefrontDocumentPlanning.key(visitor('/shop?utm_source=x&fbclid=y')))?.document?.cacheKey).toBe(plain);
    expect((await StorefrontDocumentPlanning.key(visitor('/shop?find=x')))?.document?.cacheKey).toBeNull();
    expect((await StorefrontDocumentPlanning.key(visitor('/shop', { host: 'shop.test', cookie: `${CookieConstants.SITE_PREVIEW}=t` })))?.document?.cacheKey).toBeNull();
    expect(await StorefrontDocumentPlanning.key(visitor('/shop/'))).toBeNull();
    expect(routed).not.toHaveBeenCalled();
  });

  it('plans a page no copy may serve in the key call itself, deciding the proxy rules once', async () => {
    const decide = vi.spyOn(StorefrontDocumentProxyRules, 'decide').mockResolvedValue(ProxyDecision.rewrite('/fc-document/shop', null));
    vi.spyOn(StorefrontDocumentRouting, 'decide').mockResolvedValue(page);
    vi.spyOn(DocumentPlanAnswer, 'of').mockResolvedValue({ plan, render: null });
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({});
    vi.spyOn(FrontendConfigCache, 'read').mockResolvedValue({ contentRevision: 'r1' });
    const drawn = (await StorefrontDocumentPlanning.keyOrPlan(visitor('/shop?find=x'), copy))?.document;
    expect(drawn && 'answer' in drawn ? drawn.answer.plan : null).toEqual({ status: 200, locale: 'en' });
    expect(decide).toHaveBeenCalledTimes(1);
    const kept = (await StorefrontDocumentPlanning.keyOrPlan(visitor('/shop'), copy))?.document;
    expect(kept && 'cacheKey' in kept ? typeof kept.cacheKey : null).toBe('string');
  });

  it('sends a part the render shares with the plan once, in the plan', async () => {
    vi.spyOn(StorefrontDocumentProxyRules, 'decide').mockResolvedValue(ProxyDecision.rewrite('/fc-document', null));
    vi.spyOn(StorefrontDocumentRouting, 'decide').mockResolvedValue(page);
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({});
    const translations = { a: 'b' };
    const render = { request: { serverTranslations: translations, config: { own: true } }, generation: {} };
    vi.spyOn(DocumentPlanAnswer, 'of').mockResolvedValue({ plan: { ...plan, translations, frontend: { c: 1 } } as unknown as IDocumentPlan, render } as never);
    const planned = (await StorefrontDocumentPlanning.plan(visitor('/'), copy))?.document;
    expect(planned?.answer.render?.request).toEqual({ config: { own: true } });
    expect((planned?.answer.plan as unknown as Record<string, unknown>).translations).toBe(translations);
  });

  it('shares the site payloads only for a visitor with nothing personal on the request, by origin', async () => {
    vi.spyOn(StorefrontDocumentProxyRules, 'decide').mockResolvedValue(ProxyDecision.rewrite('/fc-document', null));
    const shared: string[] = [];
    vi.spyOn(StorefrontDocumentRouting, 'decide').mockImplementation(async () => { shared.push(RequestScope.shareKey()); return page; });
    vi.spyOn(DocumentPlanAnswer, 'of').mockResolvedValue({ plan, render: null });
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({});
    await StorefrontDocumentPlanning.plan(visitor('/?q=1', { host: 'Shop.Test', 'x-forwarded-proto': 'https' }), copy);
    await StorefrontDocumentPlanning.plan(visitor('/', { host: 'shop.test', cookie: `${CookieConstants.SITE_PREVIEW}=t` }), copy);
    expect(shared).toEqual(['https://shop.test', '']);
  });

  it('takes only a path, and only text headers', () => {
    expect(ForwardedVisitor.of('shop', {})).toBeNull();
    // A path that starts with `//` stays a path on the forwarded host; it never names another.
    expect(ForwardedVisitor.of('//evil.test/x', { host: 'shop.test' })!.url.href).toBe('http://shop.test//evil.test/x');
    expect(ForwardedVisitor.of(7, {})).toBeNull();
    expect(ForwardedVisitor.of('/x', { host: 'bad host name' })).toBeNull();
    const read = ForwardedVisitor.of('/x', { Host: 'shop.test', Cookie: 'a=1; a=2', n: 5 })!;
    expect([read.url.href, read.cookie('a'), read.cookie('b'), read.header('n'), read.header('HOST')]).toEqual(['http://shop.test/x', '1', null, '', 'shop.test']);
  });

  it('answers the root files the storefront serves itself, in its order, inside the visitor scope, and never runs the proxy rules for them', async () => {
    const decide = vi.spyOn(StorefrontDocumentProxyRules, 'decide');
    let host = '';
    vi.spyOn(RobotsFile, 'response').mockImplementation(async () => { host = await RequestScope.context()!.header('host'); return new Response('User-agent: *\nDisallow: /\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } }); });
    const declared = vi.spyOn(PublicRouteProxy, 'getResponse').mockImplementation(async (path) => new Response(`file ${path}`, { status: 200, headers: { 'content-type': 'application/xml' } }));
    const named = vi.spyOn(SiteIconFile, 'named');
    const robots = (await StorefrontDocumentPlanning.plan(visitor('/robots.txt'), copy))?.answer;
    expect([robots?.status, robots?.body, robots?.headers['cache-control'], robots?.ownHeadersWin, host]).toEqual([200, 'User-agent: *\nDisallow: /\n', 'no-store', false, 'shop.test']);
    for (const [path, file] of [['/sitemap.xml', 'sitemap.xml'], ['/.well-known/security.txt', '.well-known/security.txt'], ['/feeds/a%20b.xml', 'feeds/a b.xml'], ['/fc-public-route/llms.txt', 'fc-public-route/llms.txt'], ['/fc-public-route/brand.png', 'brand.png']]) {
      expect((await StorefrontDocumentPlanning.keyOrPlan(visitor(path), copy))?.answer?.body).toBe(`file ${file}`);
    }
    expect(declared).toHaveBeenCalledTimes(5);
    named.mockResolvedValueOnce('/uploads/icon.png');
    expect((await StorefrontDocumentPlanning.key(visitor('/favicon.ico')))?.answer).toEqual({ status: 302, headers: { location: '/uploads/icon.png', 'cache-control': 'public, max-age=3600' }, body: '', ownHeadersWin: false });
    named.mockResolvedValueOnce(null);
    expect((await StorefrontDocumentPlanning.plan(visitor('/apple-touch-icon.png'), copy))?.answer).toEqual({ status: 200, headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' }, body: '', publicFile: SiteIconFile.PLATFORM_MARK, ownHeadersWin: false });
    expect((await StorefrontDocumentPlanning.plan(visitor('/feeds/%zz.xml'), copy))?.answer).toMatchObject({ status: 500, body: 'Internal Server Error', ownHeadersWin: true });
    expect(decide).not.toHaveBeenCalled();
    decide.mockResolvedValueOnce(ProxyDecision.rewrite('/fc-document/.well-known/change-password', null));
    vi.spyOn(StorefrontDocumentRouting, 'decide').mockResolvedValue(page);
    vi.spyOn(DocumentPlanAnswer, 'of').mockResolvedValue({ plan, render: null });
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue({});
    expect((await StorefrontDocumentPlanning.plan(visitor('/.well-known/change-password'), copy))?.document).toBeTruthy();
    expect(decide).toHaveBeenCalledTimes(1);
    for (const other of ['/logo.png', '/fc-public-route', '/.well-known/a/b', '/a.css']) expect(StorefrontOwnFiles.owns(other), other).toBe(false);
  });
});
