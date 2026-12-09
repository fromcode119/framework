import { SiteRevisionMemo } from '@/lib/site-revision-memo';
import { SiteVisibilityVerdict } from '@/lib/document/site-visibility-verdict';
import { NextResponse } from 'next/server';
import { DocumentNotFound, DocumentRedirect } from '@fromcode119/document-plan';
import { LocaleUrlStrategy, LocalizationUtils } from '@fromcode119/core/client';
import { HomePageResolver } from '@/app/home-page-resolver';
import { QueryParamUtils } from '@/lib/query-param-utils';
import { AccountRouteGuard } from '@/lib/account-route-guard';
import { CanonicalPathRedirect } from '@/lib/canonical-path-redirect';
import { LocaleAlternateLinks } from '@/lib/locale-alternate-links';
import { DocumentCompression } from '@/lib/document/document-compression';
import { StorefrontDocumentPlan } from '@/lib/document/storefront-document-plan';
import { DocumentRenderTiming } from '@/lib/document/document-render-timing';
import { StorefrontDocumentRequest } from '@/lib/document/storefront-document-request';
import { DynamicPageResolver } from '@/lib/dynamic-page-resolver';
import { FrameworkSitePage } from '@/lib/document/framework-site-page';
import { RouteSegmentUtils } from '@/lib/route-segment-utils';
import { ThemeServerRenderer } from '@/lib/ssr/theme-server-renderer';
import { ThemeRenderInputs } from '@/lib/ssr/theme-render-inputs';
import { ThemeRenderPlan } from '@/lib/ssr/theme-render-plan';
import { StorefrontPageKind } from '@/runtime/storefront-page-kind';

/**
 * The islands document for `/` and every content path: the SAME resolution the App Router pages run
 * (locale prefix, account gate, home target, permalink fallback, canonical redirect, SEO redirect,
 * 404) — shared here instead of duplicated between `app/page.tsx` and `app/[...slug]/page.tsx` — then
 * one static HTML response: server-rendered theme + one deferred runtime script. No Next client
 * runtime, no flight payload.
 *
 * `DocumentRedirect` / `DocumentNotFound` are thrown, never caught here; the host turns them into its
 * own answer (`NextDocumentSignals` at the route).
 */
export class StorefrontDocumentRenderer {
  static async render(request: StorefrontDocumentRequest): Promise<Response> {
    const timing = new DocumentRenderTiming();
    // The route starts beside the visibility check instead of after it: waiting for the verdict first put
    // its whole round trip in front of every page. The verdict still DECIDES first — a private site gets
    // the holding page and the route's answer (or the api's 503 for its content) is discarded unseen.
    // A redirect or not-found the route throws is held as a value, so it cannot fire before the verdict.
    const routed = StorefrontDocumentRenderer.route(request, timing).then((response) => ({ response }), (error: unknown) => ({ error }));
    if (!(await timing.measure('visibility', SiteVisibilityVerdict.isReadable()))) return StorefrontDocumentRenderer.holding();
    const outcome = await routed;
    if ('error' in outcome) throw outcome.error;
    return outcome.response;
  }

  private static async route(request: StorefrontDocumentRequest, timing: DocumentRenderTiming): Promise<Response> {
    if (RouteSegmentUtils.shouldBypassDynamicRouting(request.segments)) throw new DocumentNotFound();
    const routingConfig = await timing.measure('routing', DynamicPageResolver.getLocaleRoutingConfig());
    const { pathLocale, segments } = StorefrontDocumentRenderer.stripPathLocale(request.segments, routingConfig.strategy, routingConfig.enabledLocales);
    if (RouteSegmentUtils.shouldBypassDynamicRouting(segments)) throw new DocumentNotFound();
    const slug = segments.join('/').trim();
    // A path the operator publishes in the default language only has no `/<locale>/` twin: the language
    // prefix is dropped by a permanent redirect rather than serving the fallback copy under a second address.
    if (pathLocale && slug && await LocaleAlternateLinks.isDefaultLocaleOnly(`/${slug}`)) throw new DocumentRedirect(`/${slug}`, true);
    await timing.measure('session', AccountRouteGuard.enforce(`/${slug}`, request.pathname));
    // One language for the whole document, the one its address names: `<html lang>`, the theme's render
    // and the translations must be the locale the content was resolved in.
    const locale = await timing.measure('locale', DynamicPageResolver.resolveLocale(request.searchParams, pathLocale, routingConfig.strategy));

    if (!slug) {
      const home = await timing.measure('resolve', HomePageResolver.resolve(request.searchParams, pathLocale));
      if (!home.content && !home.forcedLayout) return StorefrontDocumentRenderer.notFoundDocument(request, locale, timing);
      return StorefrontDocumentRenderer.document({
        content: home.content, resolutionType: home.resolution?.type, resolutionPlugin: home.resolution?.plugin, url: '/', requestPath: request.pathname, requestOrigin: request.origin, requestSearch: request.search, layoutName: home.forcedLayout || '', contentPreview: home.resolution?.preview === true,
        pageKind: StorefrontPageKind.HOME, locale, acceptEncoding: request.acceptEncoding,
      }, timing, request.planOnly);
    }

    // A path the framework answers itself (sign-in, registration, the account) is no miss when no content
    // claims it: reporting one logged every visit to /login as a 404 and moved the site's content revision,
    // which emptied every cached page.
    const frameworkPage = await FrameworkSitePage.resolve(slug, locale);
    const resolution = await timing.measure('resolve', DynamicPageResolver.resolveDocWithPermalinkFallbackResult(slug, request.searchParams, locale, routingConfig.strategy, !frameworkPage));
    if (resolution?.doc) {
      const canonicalTarget = CanonicalPathRedirect.resolveTarget({
        canonicalPath: resolution.canonicalPath || await HomePageResolver.homeCanonicalPath(resolution.doc, resolution.type, locale, LocalizationUtils.normalizeLocaleCode(QueryParamUtils.readSearchValue(request.searchParams, 'fallback_locale'))), requestSlug: slug, pathLocale, strategy: routingConfig.strategy, searchParams: request.searchParams,
      });
      if (canonicalTarget) throw new DocumentRedirect(canonicalTarget, true);
      return StorefrontDocumentRenderer.document({
        content: resolution.doc, resolutionType: resolution.type, resolutionPlugin: resolution.plugin, url: `/${slug}`, requestPath: request.pathname, requestOrigin: request.origin, requestSearch: request.search, layoutName: '', contentPreview: resolution.preview === true,
        pageKind: StorefrontPageKind.CONTENT, locale, acceptEncoding: request.acceptEncoding,
      }, timing, request.planOnly);
    }
    const redirectRule = await timing.measure('redirect', DynamicPageResolver.redirectAfterMiss(slug, resolution, !frameworkPage));
    // A rule saying the page is gone for good: the not-found page, answered 410 so crawlers drop it.
    if (redirectRule?.gone) return StorefrontDocumentRenderer.notFoundDocument(request, locale, timing, 410);
    if (redirectRule) {
      if (redirectRule.permanent) throw new DocumentRedirect(redirectRule.target, true);
      throw new DocumentRedirect(redirectRule.target, false);
    }
    // A sign-in or account path the site has no page for: the framework's own page, in the theme's layout.
    if (frameworkPage) {
      return StorefrontDocumentRenderer.document({
        content: frameworkPage, resolutionType: undefined, url: `/${slug}`, requestPath: request.pathname, requestOrigin: request.origin, requestSearch: request.search, layoutName: '',
        pageKind: StorefrontPageKind.CONTENT, locale, acceptEncoding: request.acceptEncoding,
      }, timing, request.planOnly);
    }
    return StorefrontDocumentRenderer.notFoundDocument(request, locale, timing);
  }

  /**
   * Nothing resolved: the theme layout around the framework's 404 body (a theme's `frontend.page.404`
   * override wins), status 404, `noindex` — what the App Router's `not-found` renders, as a document
   * the runtime can hydrate. A route handler's `notFound()` would answer with an EMPTY 404 instead.
   */
  private static notFoundDocument(request: StorefrontDocumentRequest, locale: string, timing: DocumentRenderTiming, status = 404): Promise<Response> {
    return StorefrontDocumentRenderer.document({
      content: null, resolutionType: undefined, url: request.pathname, requestPath: request.pathname, requestOrigin: request.origin, requestSearch: request.search, layoutName: '', pageKind: StorefrontPageKind.NOT_FOUND,
      locale, status, notFoundPath: request.pathname, acceptEncoding: request.acceptEncoding,
    }, timing, request.planOnly);
  }

  private static stripPathLocale(raw: string[], strategy: LocaleUrlStrategy, enabledLocales: Set<string>): { pathLocale: string; segments: string[] } {
    const segments = raw.map((part) => String(part || '').trim()).filter(Boolean);
    if (strategy !== LocaleUrlStrategy.PATH || !segments.length) return { pathLocale: '', segments };
    const first = LocalizationUtils.normalizeLocaleCode(segments[0]);
    return enabledLocales.has(first) ? { pathLocale: first, segments: segments.slice(1) } : { pathLocale: '', segments };
  }

  /**
   * What an unpublished site says to a visitor.
   *
   * 503 rather than 404: the site exists and will be there later, and a 404 tells a crawler the
   * address is wrong.
   *
   * KNOWN LIMIT: the payload this decision reads is fetched server-to-server without the visitor's
   * cookies, so the storefront knows the site is private but not who is asking — an admin previewing
   * sees this too. The api-side gate already admits admins; wiring the same for SSR needs the
   * session forwarded on that fetch. Until then, previewing means publishing as `unlisted` first. `no-store` because the answer changes the moment somebody publishes, and
   * `X-Robots-Tag` because a holding page must never be the thing that gets indexed.
   */
  private static holding(): Response {
    const body = '<!doctype html><html lang="en"><head><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + '<meta name="robots" content="noindex, nofollow">'
      + '<title>Not published yet</title></head>'
      + '<body style="margin:0;display:grid;place-items:center;min-height:100vh;'
      + 'font:16px/1.5 system-ui,sans-serif;color:#334155;background:#f8fafc">'
      + '<main><p>This site is not published yet.</p></main></body></html>';

    return new Response(body, {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': '3600',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }

  private static async document(args: {
    content: unknown; resolutionType: string | undefined; resolutionPlugin?: string; url: string; requestPath: string; requestOrigin: string; requestSearch: string; layoutName: string; pageKind: StorefrontPageKind; locale: string;
    status?: number; notFoundPath?: string; acceptEncoding?: string; contentPreview?: boolean;
  }, timing: DocumentRenderTiming, planOnly: boolean): Promise<Response> {
    const { locale } = args;
    const themeRender = {
      content: args.content, locale, contentClassName: args.pageKind.contentClassName, contentStyle: args.pageKind.contentStyle, notFoundPath: args.notFoundPath, requestPath: args.requestPath,
      requestOrigin: args.requestOrigin, requestSearch: args.requestSearch, resolutionPlugin: args.resolutionPlugin, resolutionType: args.resolutionType,
    };
    if (planOnly) {
      // The plan and what the theme render needs, as data: whoever renders the document takes it from here.
      const [plan, inputs] = await Promise.all([StorefrontDocumentPlan.gather(args, timing), ThemeRenderInputs.gather(themeRender, timing)]);
      const render = inputs ? ThemeRenderPlan.of(inputs) : null;
      return new Response(JSON.stringify({ plan, render }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Fc-Document-Plan': '1' } });
    }
    const [plan, markup] = await Promise.all([
      StorefrontDocumentPlan.gather(args, timing),
      timing.measure('themeRender', ThemeServerRenderer.render({ ...themeRender, timing })),
    ]);
    const html = StorefrontDocumentPlan.assemble(plan, markup, timing);
    const encoded = timing.measureSync('compress', () => DocumentCompression.encode(html, args.acceptEncoding));
    const headers = new Headers(DocumentCompression.headers(encoded.encoding));
    headers.set('Server-Timing', timing.header(SiteRevisionMemo.timingEntries()));
    return new NextResponse(encoded.body as unknown as BodyInit, { status: args.status || 200, headers });
  }
}
