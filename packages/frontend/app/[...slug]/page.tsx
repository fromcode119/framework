import { connection } from 'next/server';
import { LocaleUrlStrategy } from '@fromcode119/core/client';
import { LocalizationUtils } from '@fromcode119/core/client';
import { ResolvedContentPage } from '@/app/resolved-content-page';
import { notFound, redirect, permanentRedirect } from 'next/navigation';
import { RouteSegmentUtils } from '@/lib/route-segment-utils';
import { QueryParamUtils } from '@/lib/query-param-utils';
import { DynamicPageResolver } from '@/lib/dynamic-page-resolver';
import { HomePageResolver } from '@/app/home-page-resolver';
import { CanonicalPathRedirect } from '@/lib/canonical-path-redirect';
import { ResolvedContentMetadata } from '@/lib/resolved-content-metadata';
import { NextDocumentSignals } from '@/lib/next-document-signals';
import { AccountRouteGuard } from '@/lib/account-route-guard';
import { LocaleAlternateLinks } from '@/lib/locale-alternate-links';

export class DynamicContentPageRoute {
  static async generateMetadata({ params, searchParams }: {
    params: ({ slug?: string[] } | Promise<{ slug?: string[] }>);
    searchParams?: (Record<string, string | string[] | undefined> | Promise<Record<string, string | string[] | undefined>>);
  }) {

    // Opt into dynamic rendering without a route-segment `export const`.
    await connection();
    const resolvedParams = await params;
    const resolvedSearchParams = await QueryParamUtils.resolveSearchParams(searchParams);
    const slugArray = Array.isArray(resolvedParams?.slug) ? resolvedParams.slug : [];
    if (RouteSegmentUtils.shouldBypassDynamicRouting(slugArray)) {
      return {};
    }
    const routingConfig = await DynamicPageResolver.getLocaleRoutingConfig();
    let pathLocale = '';
    let normalizedSegments = slugArray.map((part) => String(part || '').trim()).filter(Boolean);
    if (routingConfig.strategy === LocaleUrlStrategy.PATH && normalizedSegments.length) {
      const firstSegmentLocale = LocalizationUtils.normalizeLocaleCode(normalizedSegments[0]);
      if (routingConfig.enabledLocales.has(firstSegmentLocale)) {
        pathLocale = firstSegmentLocale;
        normalizedSegments = normalizedSegments.slice(1);
      }
    }
    if (RouteSegmentUtils.shouldBypassDynamicRouting(normalizedSegments)) {
      return {};
    }
    const slug = normalizedSegments.join('/').trim();
    const locale = await DynamicPageResolver.resolveLocale(resolvedSearchParams, pathLocale, routingConfig.strategy);
    const fallbackLocale = LocalizationUtils.normalizeLocaleCode(QueryParamUtils.readSearchValue(resolvedSearchParams, 'fallback_locale'));
    if (!slug) {
      const { content, resolution } = await DynamicPageResolver.resolveHomeTarget(locale, fallbackLocale, resolvedSearchParams);
      return ResolvedContentMetadata.buildEnriched((content as Record<string, unknown> | null) || null, resolution?.type, '/');
    }
    const resolution = await DynamicPageResolver.resolveDocWithPermalinkFallbackResult(
      slug,
      resolvedSearchParams,
      locale,
      routingConfig.strategy,
    );
    return ResolvedContentMetadata.buildEnriched(resolution?.doc || null, resolution?.type, `/${slug}`);
  }

  static async render({ params, searchParams }: {
    params: ({ slug?: string[] } | Promise<{ slug?: string[] }>);
    searchParams?: (Record<string, string | string[] | undefined> | Promise<Record<string, string | string[] | undefined>>);
  }) {

    const resolvedParams = await params;
    const resolvedSearchParams = await QueryParamUtils.resolveSearchParams(searchParams);
    const slugArray = Array.isArray(resolvedParams?.slug) ? resolvedParams.slug : [];
    if (RouteSegmentUtils.shouldBypassDynamicRouting(slugArray)) {
      notFound();
    }
    const routingConfig = await DynamicPageResolver.getLocaleRoutingConfig();
    let pathLocale = '';
    let normalizedSegments = slugArray.map((part) => String(part || '').trim()).filter(Boolean);
    if (routingConfig.strategy === LocaleUrlStrategy.PATH && normalizedSegments.length) {
      const firstSegmentLocale = LocalizationUtils.normalizeLocaleCode(normalizedSegments[0]);
      if (routingConfig.enabledLocales.has(firstSegmentLocale)) {
        pathLocale = firstSegmentLocale;
        normalizedSegments = normalizedSegments.slice(1);
      }
    }
    if (RouteSegmentUtils.shouldBypassDynamicRouting(normalizedSegments)) {
      notFound();
    }
    const slug = normalizedSegments.join('/').trim();
    // Before ANY content resolves: the account is private, and it is client-rendered, so without this
    // a guest received the whole shell and every section name and was only bounced once a client
    // component had mounted and asked. Matched on the locale-stripped path, returned to the path the
    // visitor actually typed. A no-op everywhere outside `/account`.
    await NextDocumentSignals.translate(() => AccountRouteGuard.enforce(`/${slug}`, `/${slugArray.join('/')}`));
    // A path the operator publishes in the default language only has no `/<locale>/` twin: the language
    // prefix is dropped by a permanent redirect rather than serving the fallback copy under a second address.
    if (pathLocale && slug && await LocaleAlternateLinks.isDefaultLocaleOnly(`/${slug}`)) permanentRedirect(`/${slug}`);
    const locale = await DynamicPageResolver.resolveLocale(resolvedSearchParams, pathLocale, routingConfig.strategy);
    const fallbackLocale = LocalizationUtils.normalizeLocaleCode(QueryParamUtils.readSearchValue(resolvedSearchParams, 'fallback_locale'));
    if (!slug) {
      const { content, resolution } = await DynamicPageResolver.resolveHomeTarget(locale, fallbackLocale, resolvedSearchParams);
      if (!content) notFound();
      return ResolvedContentPage.render({ content, strategy: routingConfig.strategy, resolutionType: resolution?.type, requestPath: '/', resolutionPlugin: resolution?.plugin || '' });
    }
    const resolution = await DynamicPageResolver.resolveDocWithPermalinkFallbackResult(slug, resolvedSearchParams, locale, routingConfig.strategy, true);
    if (resolution?.doc) {
      // The document resolved — but a document has ONE home, and several routes can match the same
      // one (a product's own permalink and the generic `/shop/:slug` detail route both find it). Send
      // the visitor to the path its owning plugin declares BEFORE rendering: painting the page here
      // would publish the same document twice, each copy claiming to be the original.
      const canonicalTarget = CanonicalPathRedirect.resolveTarget({
        canonicalPath: resolution.canonicalPath || await HomePageResolver.homeCanonicalPath(resolution.doc, resolution.type, locale, fallbackLocale),
        requestSlug: slug,
        pathLocale,
        strategy: routingConfig.strategy,
        searchParams: resolvedSearchParams,
      });
      if (canonicalTarget) permanentRedirect(canonicalTarget);
      return ResolvedContentPage.render({ content: resolution.doc, strategy: routingConfig.strategy, resolutionType: resolution.type, requestPath: `/${slug}`, resolutionPlugin: resolution.plugin });
    }
    // Nothing resolved at this path — honour a configured SEO redirect (retired URL) before 404ing.
    const redirectRule = await DynamicPageResolver.redirectAfterMiss(slug, resolution);
    if (redirectRule && !redirectRule.gone) {
      if (redirectRule.permanent) permanentRedirect(redirectRule.target);
      redirect(redirectRule.target);
    }
    notFound();
  }
}
