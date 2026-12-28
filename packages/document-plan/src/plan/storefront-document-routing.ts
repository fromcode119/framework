import { LocaleUrlStrategy, LocalizationUtils, RouteSegmentUtils, StorefrontPageKind } from '@fromcode119/core/client';
import { DocumentNotFound } from '../document-not-found';
import { DocumentRedirect } from '../document-redirect';
import { IDocumentCopy } from '../interfaces/document-copy.interface';
import { IDocumentRouteRequest } from '../interfaces/document-route-request.interface';
import { AccountRouteGuard } from '../resolution/account-route-guard';
import { CanonicalPathRedirect } from '../resolution/canonical-path-redirect';
import { DynamicPageResolver } from '../resolution/dynamic-page-resolver';
import { FrameworkSitePage } from '../resolution/framework-site-page';
import { HomePageResolver } from '../resolution/home-page-resolver';
import { QueryParamUtils } from '../resolution/query-param-utils';
import { AdvertisingParams } from './advertising-params';
import { DocumentRenderTiming } from './document/document-render-timing';
import { SiteVisibilityVerdict } from './document/site-visibility-verdict';
import { DocumentRoute } from './document-route';
import { LocaleAlternateLinks } from './locale-alternate-links';
import { AccountPageForesight } from './theme/account-page-foresight';
import { AccountPagePrefetcher } from './theme/account-page-prefetcher';

/**
 * Where a visited address leads, decided once for every host: the SAME resolution the App Router pages run
 * (locale prefix, account gate, home target, permalink fallback, canonical redirect, SEO redirect, 404).
 * The answer is a `DocumentRoute` (the holding page, or a document to gather and render); a redirect or a
 * miss is thrown as `DocumentRedirect` / `DocumentNotFound` for the host to answer its own way.
 */
export class StorefrontDocumentRouting {
  static async decide(request: IDocumentRouteRequest, copy: IDocumentCopy, timing: DocumentRenderTiming): Promise<DocumentRoute> {
    // The route starts beside the visibility check instead of after it: waiting for the verdict first put
    // its whole round trip in front of every page. The verdict still DECIDES first: a private site gets
    // the holding page and the route's answer (or the api's 503 for its content) is discarded unseen.
    // A redirect or not-found the route throws is held as a value, so it cannot fire before the verdict.
    const routed = StorefrontDocumentRouting.route(request, copy, timing).then((route) => ({ route }), (error: unknown) => ({ error }));
    if (!(await timing.measure('visibility', SiteVisibilityVerdict.isReadable()))) return DocumentRoute.holding();
    const outcome = await routed;
    if ('error' in outcome) throw outcome.error;
    return outcome.route;
  }

  private static async route(request: IDocumentRouteRequest, copy: IDocumentCopy, timing: DocumentRenderTiming): Promise<DocumentRoute> {
    if (RouteSegmentUtils.shouldBypassDynamicRouting(request.segments)) throw new DocumentNotFound();
    const routingConfig = await timing.measure('routing', DynamicPageResolver.getLocaleRoutingConfig());
    const { pathLocale, segments } = StorefrontDocumentRouting.stripPathLocale(request.segments, routingConfig.strategy, routingConfig.enabledLocales);
    if (RouteSegmentUtils.shouldBypassDynamicRouting(segments)) throw new DocumentNotFound();
    const slug = segments.join('/').trim();
    // A path the operator publishes in the default language only has no `/<locale>/` twin: the language
    // prefix is dropped by a permanent redirect rather than serving the fallback copy under a second address.
    if (pathLocale && slug && await LocaleAlternateLinks.isDefaultLocaleOnly(`/${slug}`)) throw new DocumentRedirect(`/${slug}`, true);
    // One language for the whole document, the one its address names: `<html lang>`, the theme's render
    // and the translations must be the locale the content was resolved in.
    const locale = await timing.measure('locale', DynamicPageResolver.resolveLocale(request.searchParams, pathLocale, routingConfig.strategy));
    const isAccount = AccountRouteGuard.covers(`/${slug}`);
    // An account page's own records and its content are asked for while the session is confirmed, not after it. The
    // guard still DECIDES: what it refuses leaves by its redirect and none of the answers is read.
    if (isAccount) {
      void AccountPagePrefetcher.ahead(`/${slug}`, locale).catch(() => undefined);
      void AccountPageForesight.learnAddress(request.pathname, request.search, `/${slug}`, locale).catch(() => undefined);
      void DynamicPageResolver.resolveDocWithPermalinkFallbackResult(slug, request.searchParams, locale, routingConfig.strategy).catch(() => undefined);
    }
    await timing.measure('session', AccountRouteGuard.enforce(`/${slug}`, request.pathname));

    if (!slug) {
      const home = await timing.measure('resolve', HomePageResolver.resolve(request.searchParams, pathLocale));
      if (!home.content && !home.forcedLayout) return StorefrontDocumentRouting.notFoundDocument(request, locale);
      return DocumentRoute.document({
        content: home.content, resolutionType: home.resolution?.type, resolutionPlugin: home.resolution?.plugin, url: '/', requestPath: request.pathname, requestOrigin: request.origin, requestSearch: AdvertisingParams.without(request.search), layoutName: home.forcedLayout || '', contentPreview: home.resolution?.preview === true,
        pageKind: StorefrontPageKind.HOME, locale,
      });
    }

    // A path the framework answers itself (sign-in, registration, the account, a link from an email) is no miss
    // when no content claims it: reporting one logged every visit to /login as a 404 and moved the site's content
    // revision, which emptied every cached page.
    const frameworkPage = await FrameworkSitePage.resolve(slug, locale, copy);
    // A share link's address carries its token: the page is the content page that brands every share link, and
    // the document is drawn without the token (`FrameworkSitePage`).
    const contentSlug = FrameworkSitePage.contentSlug(slug);
    const credential = contentSlug !== slug;
    const requestPath = credential ? request.pathname.slice(0, request.pathname.lastIndexOf('/')) : request.pathname;
    const resolution = await timing.measure('resolve', DynamicPageResolver.resolveDocWithPermalinkFallbackResult(contentSlug, request.searchParams, locale, routingConfig.strategy, !frameworkPage));
    if (resolution?.doc) {
      const canonicalTarget = credential ? null : CanonicalPathRedirect.resolveTarget({
        canonicalPath: resolution.canonicalPath || (isAccount ? '' : await HomePageResolver.homeCanonicalPath(resolution.doc, resolution.type, locale, LocalizationUtils.normalizeLocaleCode(QueryParamUtils.readSearchValue(request.searchParams, 'fallback_locale')))), requestSlug: slug, pathLocale, strategy: routingConfig.strategy, searchParams: request.searchParams,
      });
      if (canonicalTarget) throw new DocumentRedirect(canonicalTarget, true);
      return DocumentRoute.document({
        content: FrameworkSitePage.withFormFacts(resolution.doc, frameworkPage), resolutionType: resolution.type, resolutionPlugin: resolution.plugin, url: `/${contentSlug}`, requestPath, requestOrigin: request.origin, requestSearch: AdvertisingParams.without(request.search), layoutName: '', contentPreview: resolution.preview === true,
        pageKind: StorefrontPageKind.CONTENT, locale, unlisted: credential,
      });
    }
    const redirectRule = await timing.measure('redirect', DynamicPageResolver.redirectAfterMiss(slug, resolution, !frameworkPage));
    // A rule saying the page is gone for good: the not-found page, answered 410 so crawlers drop it.
    if (redirectRule?.gone) return StorefrontDocumentRouting.notFoundDocument(request, locale, 410);
    if (redirectRule) {
      if (redirectRule.permanent) throw new DocumentRedirect(redirectRule.target, true);
      throw new DocumentRedirect(redirectRule.target, false);
    }
    // A path the framework answers itself that the site has no page for: the framework's own page, in the theme's layout.
    if (frameworkPage) {
      const signUp = await FrameworkSitePage.signUpElsewhere(frameworkPage);
      if (signUp) throw new DocumentRedirect(`${signUp}${request.search}`, false);
      return DocumentRoute.document({
        content: frameworkPage, resolutionType: undefined, url: `/${contentSlug}`, requestPath, requestOrigin: request.origin, requestSearch: AdvertisingParams.without(request.search), layoutName: '',
        pageKind: StorefrontPageKind.CONTENT, locale, unlisted: credential,
      });
    }
    return StorefrontDocumentRouting.notFoundDocument(request, locale);
  }

  /**
   * The not-found document for an address the storefront has no route for at all (a file name nothing serves, a path
   * under its own build's prefix): what its not-found page answers there, in the site's language, or the holding page
   * for a site this request may not read.
   */
  static async notFound(request: IDocumentRouteRequest, timing: DocumentRenderTiming): Promise<DocumentRoute> {
    if (!(await timing.measure('visibility', SiteVisibilityVerdict.isReadable()))) return DocumentRoute.holding();
    const routingConfig = await timing.measure('routing', DynamicPageResolver.getLocaleRoutingConfig());
    const locale = await timing.measure('locale', DynamicPageResolver.resolveLocale(request.searchParams, '', routingConfig.strategy));
    return StorefrontDocumentRouting.notFoundDocument(request, locale);
  }

  /**
   * Nothing resolved: the theme layout around the framework's 404 body (a theme's `frontend.page.404`
   * override wins), status 404, `noindex` — what the App Router's `not-found` renders, as a document
   * the runtime can hydrate. A route handler's `notFound()` would answer with an EMPTY 404 instead.
   */
  private static notFoundDocument(request: IDocumentRouteRequest, locale: string, status = 404): DocumentRoute {
    return DocumentRoute.document({
      content: null, resolutionType: undefined, url: request.pathname, requestPath: request.pathname, requestOrigin: request.origin, requestSearch: AdvertisingParams.without(request.search), layoutName: '', pageKind: StorefrontPageKind.NOT_FOUND,
      locale, status, notFoundPath: request.pathname,
    });
  }

  private static stripPathLocale(raw: string[], strategy: LocaleUrlStrategy, enabledLocales: Set<string>): { pathLocale: string; segments: string[] } {
    const segments = raw.map((part) => String(part || '').trim()).filter(Boolean);
    if (strategy !== LocaleUrlStrategy.PATH || !segments.length) return { pathLocale: '', segments };
    const first = LocalizationUtils.normalizeLocaleCode(segments[0]);
    return enabledLocales.has(first) ? { pathLocale: first, segments: segments.slice(1) } : { pathLocale: '', segments };
  }

}
