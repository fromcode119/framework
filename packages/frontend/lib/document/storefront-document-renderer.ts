import { SiteRevisionMemo } from '@/lib/site-revision-memo';
import { SiteVisibilityVerdict } from '@/lib/document/site-visibility-verdict';
import { NextResponse } from 'next/server';
import { ServerApiPaths } from '@/lib/server-api/server-api-paths';
import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { LocaleUrlStrategy, LocalizationUtils, SystemConstants } from '@fromcode119/core/client';
import { HomePageResolver } from '@/app/home-page-resolver';
import { QueryParamUtils } from '@/lib/query-param-utils';
import { AccountRouteGuard } from '@/lib/account-route-guard';
import { CanonicalPathRedirect } from '@/lib/canonical-path-redirect';
import { LocaleAlternateLinks } from '@/lib/locale-alternate-links';
import { DocumentCompression } from '@/lib/document/document-compression';
import { DocumentRenderTiming } from '@/lib/document/document-render-timing';
import { DocumentMarkupRenderer } from '@/lib/document/document-markup-renderer';
import { DocumentView } from '@/lib/document/document-view';
import { FrontendLayoutStylesheets } from '@/lib/document/frontend-layout-stylesheets';
import { FrontendRuntimeAssetManifest } from '@/lib/document/frontend-runtime-asset-manifest';
import { StorefrontDocumentRequest } from '@/lib/document/storefront-document-request';
import { ThemeHeadModel } from '@/lib/document/theme-head-model';
import { DynamicPageResolver } from '@/lib/dynamic-page-resolver';
import { FrameworkSitePage } from '@/lib/document/framework-site-page';
import { DocumentContactProtection } from '@/lib/contact/document-contact-protection';
import { FrontendConfigCache } from '@/lib/frontend-config-cache';
import { FrontendTranslationsCache } from '@/lib/frontend-translations-cache';
import { PluginInjectionRenderer } from '@/lib/plugin-injection-renderer';
import { ResolvedContentMetadata } from '@/lib/resolved-content-metadata';
import { RouteSegmentUtils } from '@/lib/route-segment-utils';
import { ServerApiUtils } from '@/lib/server-api/server-api';
import { PageDocPrefetchRequestCache } from '@/lib/theme/page-doc-prefetch-request-cache';
import { ThemeServerRenderer } from '@/lib/ssr/theme-server-renderer';
import { StorefrontPageKind } from '@/runtime/storefront-page-kind';

/**
 * The islands document for `/` and every content path: the SAME resolution the App Router pages run
 * (locale prefix, account gate, home target, permalink fallback, canonical redirect, SEO redirect,
 * 404) — shared here instead of duplicated between `app/page.tsx` and `app/[...slug]/page.tsx` — then
 * one static HTML response: server-rendered theme + one deferred runtime script. No Next client
 * runtime, no flight payload.
 *
 * `redirect()`/`permanentRedirect()`/`notFound()` are Next's own signals and work in route handlers
 * exactly as in pages; nothing here catches them.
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
    if (RouteSegmentUtils.shouldBypassDynamicRouting(request.segments)) notFound();
    const routingConfig = await timing.measure('routing', DynamicPageResolver.getLocaleRoutingConfig());
    const { pathLocale, segments } = StorefrontDocumentRenderer.stripPathLocale(request.segments, routingConfig.strategy, routingConfig.enabledLocales);
    if (RouteSegmentUtils.shouldBypassDynamicRouting(segments)) notFound();
    const slug = segments.join('/').trim();
    // A path the operator publishes in the default language only has no `/<locale>/` twin: the language
    // prefix is dropped by a permanent redirect rather than serving the fallback copy under a second address.
    if (pathLocale && slug && await LocaleAlternateLinks.isDefaultLocaleOnly(`/${slug}`)) permanentRedirect(`/${slug}`);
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
      }, timing);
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
      if (canonicalTarget) permanentRedirect(canonicalTarget);
      return StorefrontDocumentRenderer.document({
        content: resolution.doc, resolutionType: resolution.type, resolutionPlugin: resolution.plugin, url: `/${slug}`, requestPath: request.pathname, requestOrigin: request.origin, requestSearch: request.search, layoutName: '', contentPreview: resolution.preview === true,
        pageKind: StorefrontPageKind.CONTENT, locale, acceptEncoding: request.acceptEncoding,
      }, timing);
    }
    const redirectRule = await timing.measure('redirect', DynamicPageResolver.redirectAfterMiss(slug, resolution, !frameworkPage));
    // A rule saying the page is gone for good: the not-found page, answered 410 so crawlers drop it.
    if (redirectRule?.gone) return StorefrontDocumentRenderer.notFoundDocument(request, locale, timing, 410);
    if (redirectRule) {
      if (redirectRule.permanent) permanentRedirect(redirectRule.target);
      redirect(redirectRule.target);
    }
    // A sign-in or account path the site has no page for: the framework's own page, in the theme's layout.
    if (frameworkPage) {
      return StorefrontDocumentRenderer.document({
        content: frameworkPage, resolutionType: undefined, url: `/${slug}`, requestPath: request.pathname, requestOrigin: request.origin, requestSearch: request.search, layoutName: '',
        pageKind: StorefrontPageKind.CONTENT, locale, acceptEncoding: request.acceptEncoding,
      }, timing);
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
    }, timing);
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

  /**
   * The translations the document carries. Every active plugin's dictionary was ~480 KB of the HTML
   * on a shop site — more than the page itself — so a server-rendered page inlines only the key
   * paths its render read; hydration needs exactly those, and the provider loads the rest once
   * mounted. Without a server render the browser paints from scratch, so it gets the whole set.
   */
  private static inlineTranslations(all: Record<string, unknown>, paths: string[] | undefined): { translations: Record<string, unknown>; translationsComplete: boolean } {
    if (!paths) return { translations: all, translationsComplete: true };
    const translations: Record<string, unknown> = {};
    const taken: string[] = [];
    // Sorted, so a subtree comes before the keys inside it and those keys are skipped — writing into
    // a subtree copied by reference would edit the cached dictionary.
    for (const path of [...paths].sort()) {
      if (taken.some((prefix) => path.startsWith(`${prefix}.`))) continue;
      const parts = path.split('.');
      let source: unknown = all;
      for (const part of parts) source = source && typeof source === 'object' ? (source as Record<string, unknown>)[part] : undefined;
      if (source === undefined) continue;
      let target = translations;
      for (const part of parts.slice(0, -1)) target = (target[part] ??= {}) as Record<string, unknown>;
      target[parts[parts.length - 1]] = source;
      taken.push(path);
    }
    return { translations, translationsComplete: false };
  }

  private static async document(args: {
    content: unknown; resolutionType: string | undefined; resolutionPlugin?: string; url: string; requestPath: string; requestOrigin: string; requestSearch: string; layoutName: string; pageKind: StorefrontPageKind; locale: string;
    status?: number; notFoundPath?: string; acceptEncoding?: string; contentPreview?: boolean;
  }, timing: DocumentRenderTiming): Promise<Response> {
    const content = (args.content as Record<string, unknown> | null) || null;
    const { locale } = args;
    const [page, site, schema, markup, theme, headInjections, bodyStartInjections, frontend, translations, pageDocPrefetch] = await Promise.all([
      // The robots directive is the FRAMEWORK's last word, applied after whichever plugin built the
      // head. A 404 is never indexable, and neither is a site that has not been published — that is
      // a fact about the site, not about its content, so no plugin gets to contradict it and it
      // holds even when the plugin that would normally set robots is inactive.
      timing.measure('metadata', ResolvedContentMetadata.buildEnriched(content, args.resolutionType, args.url, locale)
        .then(async (page) => (args.status === 404 || args.status === 410 || !(await SiteVisibilityVerdict.indexableOrUntenanted())
          ? { ...page, robots: { index: false, follow: false }, alternates: page.alternates?.canonical ? { canonical: page.alternates.canonical } : undefined }
          : page))),
      timing.measure('site', ResolvedContentMetadata.buildSiteMetadata()),
      timing.measure('schema', ResolvedContentMetadata.buildStructuredData(content, args.resolutionType, args.url)),
      timing.measure('themeRender', ThemeServerRenderer.render({ content: args.content, locale, contentClassName: args.pageKind.contentClassName, contentStyle: args.pageKind.contentStyle, notFoundPath: args.notFoundPath, requestPath: args.requestPath, requestOrigin: args.requestOrigin, requestSearch: args.requestSearch, resolutionPlugin: args.resolutionPlugin, resolutionType: args.resolutionType, timing })),
      timing.measure('themeHead', ThemeHeadModel.load(locale)),
      timing.measure('headInjections', PluginInjectionRenderer.loadHeadElements()),
      timing.measure('bodyInjections', PluginInjectionRenderer.loadBodyStartElements()),
      timing.measure('frontendConfig', FrontendConfigCache.read()),
      timing.measure('translations', FrontendTranslationsCache.read(locale)),
      timing.measure('prefetch', PageDocPrefetchRequestCache.read(args.content, args.requestSearch, args.resolutionPlugin || '', args.resolutionType || '', locale)),
    ]);
    const runtimeConfig = {
      apiUrl: ServerApiPaths.buildPublicApiBaseUrl(),
      // The plugins whose components this render actually MOUNTED: their registrations are needed
      // BEFORE hydration, so the runtime loads them eagerly instead of on browser idle. Every other
      // plugin still loads on idle — none is skipped, because a component a page shows only after an
      // interaction (a checkout drawer's booking calendar) is never mounted by the server render.
      usedPlugins: markup?.usedPlugins ?? [],
      locale,
      content,
      layoutName: args.layoutName,
      ssrRendersContentSlot: Boolean(markup?.rendersContentSlot),
      pageKind: args.pageKind.value,
      notFoundPath: args.notFoundPath || '',
      frontend: frontend || {},
      ...StorefrontDocumentRenderer.inlineTranslations(translations, markup?.translationPaths),
    };
    const preview = await SiteVisibilityVerdict.isPreview();
    const nonProduction = await SiteVisibilityVerdict.isNonProduction();
    const html = timing.measureSync('markup', () => DocumentMarkupRenderer.render(DocumentView.render, {
      lang: locale, page, site, theme, markup, headInjections, bodyStartInjections, schema, pageDocPrefetch, runtimeConfig,
      // The render already got this far, so the site is either published or this caller may preview
      // it. Only the second case says so on screen.
      preview,
      contentPreview: args.contentPreview === true,
      // The islands document said nothing about a non-production site while the root layout did.
      nonProduction,
      runtimeScriptPath: FrontendRuntimeAssetManifest.runtimeScriptPath(),
      layoutInlineCss: FrontendLayoutStylesheets.inlineCss(),
      status: args.status || 200,
    }));
    // The site's "Hide email addresses and phone numbers from harvesters" (Settings → Security). Only 'true'
    // is on — the rule the admin's switch reads, so the storefront never protects what the admin shows off.
    const publicSettings = ((frontend as Record<string, unknown> | null)?.publicSettings || {}) as Record<string, unknown>;
    const protectContacts = String(publicSettings[SystemConstants.META_KEY.CONTACT_DETAIL_PROTECTION] ?? '').trim() === 'true';
    const served = protectContacts ? DocumentContactProtection.protect(html) : html;
    const encoded = timing.measureSync('compress', () => DocumentCompression.encode(`<!DOCTYPE html>${served}`, args.acceptEncoding));
    const headers = new Headers(DocumentCompression.headers(encoded.encoding));
    headers.set('Server-Timing', timing.header(SiteRevisionMemo.timingEntries()));
    return new NextResponse(encoded.body as unknown as BodyInit, { status: args.status || 200, headers });
  }
}
