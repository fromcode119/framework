import { SiteRevisionMemo } from './site-revision-memo';
import { RequestScope } from '../request-scope';
import { ServerApiPaths } from '../server-api/server-api-paths';
import { ServerApiUnreachableError } from '../server-api/server-api-unreachable-error';
import { ServerApi } from '../server-api/server-api';

import { AccountRouteUtils, LocaleUrlStrategy, LocalizationUtils, ResolvedContentShape } from '@fromcode119/core/client';
import { FrontendPublicSettings } from './frontend-public-settings';
import { FrontendLocaleService } from './frontend-locale-service';
import { QueryParamUtils } from './query-param-utils';
import { IResolvedDocResult } from '../interfaces/resolved-doc-result.interface';
import { AccountRouteGuard } from './account-route-guard';
import { MissedResolutionFetch } from './missed-resolution-fetch';
import { StorefrontMissRedirect } from './storefront-miss-redirect';
import { IStorefrontRedirectRule } from '../interfaces/storefront-redirect-rule.interface';

export class DynamicPageResolver {
  /**
   * Per-request memoized `/system/resolve` fetch (`RequestScope.memo`), keyed by the
   * FULL query string (slug + locale + fallback_locale + preview) — a primitive key,
   * so `generateMetadata` and the page body dedupe to ONE API round-trip for the
   * identical query (storefront-performance-audit.md §1.2 / Phase 1.2). Per-request
   * only: nothing persists across requests, and the underlying fetch still forwards
   * the visitor's auth cookie and keeps `no-store`, so members-only gating is
   * evaluated with the visitor's identity exactly as before.
   *
   * Throws {@link ServerApiUnreachableError} when the API could not be reached at all. That is the
   * whole point: a transport blip used to return the same `null` as "no such page", and the route
   * then answered a hard 404 for a page that exists — telling crawlers to delist it. An
   * unreachable API must surface as a 5xx, which is honest and retryable.
   */
  private static readonly resolveFetchCache = SiteRevisionMemo.memo((queryString: string) => DynamicPageResolver.fetchAnswer(queryString), (result) => result !== undefined, 'resolve');

  /** The same answer asked for as nobody and shared by the whole site, visitors with a session included. */
  private static readonly publicAnswer = SiteRevisionMemo.memo((queryString: string) => DynamicPageResolver.fetchAnswer(queryString), (result) => result !== undefined, 'resolve-public', true);

  private static async fetchAnswer(queryString: string): Promise<Record<string, any> | null | undefined> {
    const path = ServerApiPaths.buildSystemResolvePath(queryString);
    // A preview navigation is the operator asking to see their own draft, so this one fetch also
    // presents their admin session — the API decides from that identity whether unpublished content
    // is readable. The `preview=1` in this query string is the FRONTEND's own marker (it drives the
    // decision below and keeps this memo key distinct); the API deliberately ignores it, and must
    // keep ignoring it — reading it back there is the exact hole that let anyone read drafts.
    const forwardOperatorSession = new URLSearchParams(queryString).get('preview') === '1';
    const response = (await ServerApi.serverFetchResponseOutcome(path, undefined, { forwardOperatorSession }))
      .valueOrThrow(path);
    // `null` is the api's "nothing here" (404), kept like any answer; any other failure is `undefined`, never kept.
    if (!response) return undefined;
    if (!response.ok) return response.status === 404 ? null : undefined;
    return await response.json() as Record<string, any>;
  }

  /**
   * An account path is opened by people whose lookups are never shared, and a site rarely has a page of its own there.
   * "Nothing published here" is one answer for everybody, so it is shared; a page that IS there is read as the visitor.
   */
  private static async answer(slug: string, queryString: string, preview: boolean): Promise<Record<string, any> | null | undefined> {
    const shared = !preview && AccountRouteGuard.covers(`/${slug}`) ? await DynamicPageResolver.publicAnswer(queryString) : undefined;
    return shared === null ? null : DynamicPageResolver.resolveFetchCache(queryString);
  }

  /**
   * The `/system/resolve` answer for one query string, from the same memo the page resolution reads:
   * shared across anonymous requests while the site's content revision holds, per request otherwise.
   * Anything else that resolves a slug (the home page, a canonical-path check) asks here instead of
   * fetching on its own, so a path is resolved once per revision, not once per request.
   */
  static resolveQuery(queryString: string): Promise<Record<string, any> | null | undefined> {
    return DynamicPageResolver.resolveFetchCache(queryString);
  }

  static async readSettingValue(key: string): Promise<string> {
    return FrontendPublicSettings.readSettingValue(key);
  }

  static async getLocaleRoutingConfig(): Promise<{ strategy: LocaleUrlStrategy; enabledLocales: Set<string> }> {
    const [strategyValue, enabledLocalesValue, localizationLocalesValue] = await Promise.all([
      DynamicPageResolver.readSettingValue('locale_url_strategy'),
      DynamicPageResolver.readSettingValue('enabled_locales'),
      DynamicPageResolver.readSettingValue('localization_locales'),
    ]);

    const strategy: LocaleUrlStrategy = LocaleUrlStrategy.resolve(strategyValue);

    const enabledLocales = new Set<string>();
    String(enabledLocalesValue || '')
      .split(',')
      .map((item) => LocalizationUtils.normalizeLocaleCode(item))
      .filter(Boolean)
      .forEach((code) => enabledLocales.add(code));

    if (localizationLocalesValue) {
      try {
        const parsed = JSON.parse(localizationLocalesValue);
        if (Array.isArray(parsed)) {
          parsed.forEach((entry: any) => {
            const code = LocalizationUtils.normalizeLocaleCode(entry?.code || entry?.isoCode || entry?.locale);
            if (!code) return;
            if (entry?.enabled === false) return;
            enabledLocales.add(code);
          });
        }
      } catch {
        // no-op
      }
    }

    if (!enabledLocales.size) enabledLocales.add('en');
    return { strategy, enabledLocales };
  }

  static async resolveLocale(
    searchParams: Record<string, string | string[] | undefined> | undefined,
    pathLocale: string | undefined,
    strategy: LocaleUrlStrategy,
  ): Promise<string> {
    return FrontendLocaleService.resolveLocale(searchParams, pathLocale, strategy);
  }

  static async resolveDocResult(
    slug: string,
    searchParams: Record<string, string | string[] | undefined> | undefined,
    localeOverride: string | undefined,
    strategy: LocaleUrlStrategy,
    reportMiss = false,
  ): Promise<IResolvedDocResult | null> {
    const query = new URLSearchParams();
    query.set('slug', slug);
    const locale = await DynamicPageResolver.resolveLocale(searchParams, localeOverride, strategy);
    const fallbackLocale = LocalizationUtils.normalizeLocaleCode(QueryParamUtils.readSearchValue(searchParams, 'fallback_locale'));
    if (locale) query.set('locale', locale);
    if (fallbackLocale) query.set('fallback_locale', fallbackLocale);
    if (QueryParamUtils.isPreviewMode(searchParams)) query.set('preview', '1');
    // Preview navigations present the operator's session, which only `resolveFetchCache` forwards.
    const missReported = reportMiss && !QueryParamUtils.isPreviewMode(searchParams);
    if (missReported) query.set('missed', '1');

    const result = missReported
      ? await MissedResolutionFetch.fetch(query.toString())
      : await DynamicPageResolver.answer(slug, query.toString(), QueryParamUtils.isPreviewMode(searchParams));
    if (!result) return missReported ? { type: '', plugin: '', doc: null, canonicalPath: '', redirect: null, missReported } : null;

    return {
      type: String(result?.type || '').trim(),
      plugin: String(result?.plugin || '').trim(),
      doc: ResolvedContentShape.normalize((result?.doc as Record<string, unknown> | null) || null),
      canonicalPath: String(result?.canonicalPath || '').trim(),
      redirect: StorefrontMissRedirect.of(result),
      missReported,
      preview: result?.preview === true,
    };
  }

  /** See StorefrontMissRedirect.afterMiss. */
  static async redirectAfterMiss(slug: string, resolution: IResolvedDocResult | null, reportable = true): Promise<IStorefrontRedirectRule | null> {
    return StorefrontMissRedirect.afterMiss(slug, resolution, reportable);
  }

  /** See StorefrontMissRedirect.lookup. */
  static async resolveRedirect(slug: string): Promise<IStorefrontRedirectRule | null> {
    return StorefrontMissRedirect.lookup(slug);
  }

  static async resolveDocWithPermalinkFallback(
    slug: string,
    searchParams: Record<string, string | string[] | undefined> | undefined,
    localeOverride: string | undefined,
    strategy: LocaleUrlStrategy,
  ): Promise<any | null> {
    const result = await DynamicPageResolver.resolveDocWithPermalinkFallbackResult(slug, searchParams, localeOverride, strategy);
    return result?.doc || null;
  }

  /**
   * `reportMiss`: this lookup is the request's last word on the path, so the API may report a miss from
   * it. An account section still has the account base to try, so its first lookup never reports.
   * (The API normalizes `slug` and `/slug` to the same path, so one lookup covers both spellings.)
   */
  static async resolveDocWithPermalinkFallbackResult(
    slug: string,
    searchParams: Record<string, string | string[] | undefined> | undefined,
    localeOverride: string | undefined,
    strategy: LocaleUrlStrategy,
    reportMiss = false,
  ): Promise<IResolvedDocResult | null> {
    const cleanSlug = String(slug || '').trim().replace(/^\/+/, '');
    if (!cleanSlug) return null;

    const isAccountSection = DynamicPageResolver.isAccountSection(cleanSlug);
    const exact = DynamicPageResolver.resolveDocResult(cleanSlug, searchParams, localeOverride, strategy, reportMiss && !isAccountSection);
    if (!isAccountSection) return exact;
    // A section almost never has a page of its own, so the account page is asked for beside it, not after it.
    const account = DynamicPageResolver.resolveAccountSection(cleanSlug, searchParams, localeOverride, strategy).then((result) => ({ result }), (error: unknown) => ({ error }));
    const doc = await exact;
    if (doc?.doc) return doc;
    const answer = await account;
    if ('error' in answer) throw answer.error;
    return answer.result;
  }

  private static isAccountSection(cleanSlug: string): boolean {
    const base = AccountRouteUtils.base().replace(/^\/+|\/+$/g, '');
    return Boolean(base) && cleanSlug.startsWith(`${base}/`);
  }

  /**
   * An account SECTION (`/account/orders`, `/account/profile`, …) is the account page: its shell picks
   * the section from the URL. Only the base page exists as content, so a section opened directly — a
   * bookmark, a refresh, a link in an email — resolved nothing and answered 404, while the same page
   * reached by clicking inside the account worked. The base page answers for every section, and it
   * keeps no canonical path: redirecting to it would drop the section the visitor asked for.
   */
  private static async resolveAccountSection(
    cleanSlug: string,
    searchParams: Record<string, string | string[] | undefined> | undefined,
    localeOverride: string | undefined,
    strategy: LocaleUrlStrategy,
  ): Promise<IResolvedDocResult | null> {
    const base = AccountRouteUtils.base().replace(/^\/+|\/+$/g, '');
    if (!base || !cleanSlug.startsWith(`${base}/`)) return null;
    const account = await DynamicPageResolver.resolveDocResult(base, searchParams, localeOverride, strategy);
    return account?.doc ? { ...account, canonicalPath: '' } : account;
  }

  static async resolveBySlugResult(
    slug: string,
    locale: string,
    fallbackLocale: string,
    searchParams?: Record<string, string | string[] | undefined>,
  ): Promise<IResolvedDocResult | null> {
    const query = new URLSearchParams();
    query.set('slug', slug);
    if (locale) query.set('locale', locale);
    if (fallbackLocale) query.set('fallback_locale', fallbackLocale);
    if (QueryParamUtils.isPreviewMode(searchParams)) query.set('preview', '1');

    const result = await DynamicPageResolver.resolveFetchCache(query.toString());
    return {
      type: String(result?.type || '').trim(),
      plugin: String(result?.plugin || '').trim(),
      doc: ResolvedContentShape.normalize((result?.doc as Record<string, unknown> | null) || null),
      canonicalPath: String(result?.canonicalPath || '').trim(),
      preview: result?.preview === true,
    };
  }

  private static isHomeCandidate(result: IResolvedDocResult | null): boolean {
    if (!result?.doc) {
      return false;
    }

    return Boolean(
      ResolvedContentShape.resolveSlug(result.doc)
      || ResolvedContentShape.resolveTitle(result.doc)
      || ResolvedContentShape.resolveLayoutName(result.doc)
      || ResolvedContentShape.hasRenderableContent(result.doc)
    );
  }

  static async resolveHomeTarget(
    locale: string,
    fallbackLocale: string,
    searchParams?: Record<string, string | string[] | undefined>,
  ): Promise<{ content: any | null; forcedLayout: string | null; resolution: IResolvedDocResult | null }> {
    const target = (await DynamicPageResolver.readSettingValue('routing_home_target')) || 'auto';

    if (target.startsWith('layout:')) {
      const forcedLayout = target.slice('layout:'.length).trim();
      return { content: null, forcedLayout: forcedLayout || null, resolution: null };
    }

    if (target.startsWith('collection:')) {
      const parts = target.split(':');
      const collectionSlug = parts[1];
      const recordId = parts.slice(2).join(':');
      if (collectionSlug && recordId) {
        const result = await ServerApi.serverFetchJson(ServerApiPaths.buildCollectionLookupPath(collectionSlug, { id: recordId, limit: 1 }));
        const doc = ServerApi.extractFirstDoc(result);
        if (doc) {
          const normalized = ResolvedContentShape.normalize(doc as Record<string, unknown>);
          // An operator pinned this record to the home route, so home IS where it belongs — declaring
          // any other canonical path here would bounce every visitor straight off the front page.
          return { content: normalized, forcedLayout: null, resolution: { type: '', plugin: '', doc: normalized, canonicalPath: '' } };
        }
      }
    }

    const byRoot = await DynamicPageResolver.resolveBySlugResult('/', locale, fallbackLocale, searchParams);
    if (DynamicPageResolver.isHomeCandidate(byRoot)) {
      return { content: byRoot?.doc || null, forcedLayout: null, resolution: byRoot };
    }

    const byHome = await DynamicPageResolver.resolveBySlugResult('home', locale, fallbackLocale, searchParams);
    if (DynamicPageResolver.isHomeCandidate(byHome)) {
      return { content: byHome?.doc || null, forcedLayout: null, resolution: byHome };
    }

    return { content: null, forcedLayout: null, resolution: null };
  }
}
