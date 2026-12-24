import { ServerApiHost } from '../../server-api/server-api-host';
import { ResponseDrain } from '../../server-api/response-drain';
import { ServerApiPaths } from '../../server-api/server-api-paths';
import { ServerApi } from '../../server-api/server-api';
import { ApiVersionUtils, RuntimeConstants } from '@fromcode119/core/client';
import { ThemePrefetchApiEntry } from './theme-prefetch-api-entry';
import { ILcpImagePreload } from '../../interfaces/lcp-image-preload.interface';

/**
 * Fetches plugin data server-side based on theme.json `ui.prefetchApis` config
 * and returns a record keyed by the declared entry `key`.
 *
 * The caller should inject the result as the page's prefetch JSON (`PagePrefetch`)
 * so theme components can hydrate immediately without waiting for a client-side
 * API round-trip.
 *
 * @example theme.json
 * ```json
 * "ui": {
 *   "prefetchApis": [
 *     { "key": "products", "pluginSlug": "<plugin>", "path": "/products", "query": { "limit": "50" } }
 *   ]
 * }
 * ```
 */
export class ThemeDataPrefetcher {
  /**
   * How long to wait before the single retry below. Short on purpose: this is a startup race, not a
   * backoff strategy — the API is either seconds from ready or genuinely down.
   */
  private static readonly RETRY_DELAY_MS = 400;

  /**
   * One entry's payload, with a single retry.
   *
   * A failure here used to be swallowed as "non-critical", which is true of the FETCH and false of its
   * consequence: the page renders without that data and Next caches THAT render, so one unlucky request
   * — the first one after a restart, when the API is still coming up — serves a page missing its social
   * proof until the cache revalidates. Every visitor in that window sees the broken version.
   *
   * Retrying once inside the same render fixes the render that gets cached, which is the only one that
   * matters. A genuinely absent API still degrades to no prefetch, exactly as before.
   *
   * Shared with `PageDocPrefetcher`: every server-side prefetch reaches the API through this, so none
   * can be the one that forgot the tenant or a shared cache.
   */
  static async fetchEntry(entryUrl: string, locale = ''): Promise<unknown | undefined> {
    // In the document's language: asked without it, the api answered a `/bg` page's menus in the site's default.
    const url = locale ? `${entryUrl}${entryUrl.includes('?') ? '&' : '?'}locale=${encodeURIComponent(locale)}` : entryUrl;
    // THE TENANT, and the reason this whole mechanism was dead. A server-to-server fetch reaches the
    // API as `Host: api:3000`, and on a multi-tenant deployment the API routes by host — so every
    // prefetch resolved no site and was refused. Nothing failed loudly: the payload came back empty,
    // no prefetch JSON was emitted, and every consumer quietly fell through to
    // its client fetch. The navigation menus have been arriving one round trip late ever since, and
    // any consumer WITHOUT a fallback would simply have rendered nothing.
    const forwardedHeaders = await ServerApi.buildForwardedAuthHeaders();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        // `no-store`, NOT the revalidating cache this used to ask for. Next keys its fetch cache on
        // the URL and the options and NOT on the headers, so the moment this became tenant-aware a
        // shared cache entry would serve one customer's navigation and content to another. The call
        // is already memoised per request by `ThemePrefetchRequestCache`, so the cache bought little
        // and could not be kept safely.
        const response = await ServerApiHost.transport().fetch(url, {
          cache: 'no-store',
          headers: forwardedHeaders,
        } as RequestInit);
        if (response.ok) return await response.json();
        ResponseDrain.discard(response);
        // A 4xx is the API's answer, not the API coming up: the entry names a plugin this site does not
        // run, or a record that is not there. Asking again gives the same answer 400 ms later — on every
        // page of such a site — so only an API that did not answer (5xx, or no connection) is retried.
        if (response.status < 500) return undefined;
      } catch {
        // Fall through to the retry; a second failure degrades to no prefetch for this entry.
      }
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, ThemeDataPrefetcher.RETRY_DELAY_MS));
      }
    }
    return undefined;
  }

  static async prefetch(theme: Record<string, any>, locale = ''): Promise<Record<string, unknown>> {
    const apis = Array.isArray(theme.ui?.prefetchApis)
      ? (theme.ui.prefetchApis as ThemePrefetchApiEntry[])
      : [];
    if (!apis.length) return {};

    const internalBase = ServerApiHost.transport().internalBase();
    const results: Record<string, unknown> = {};

    await Promise.allSettled(
      apis.map(async (entry) => {
        const key = String(entry?.key || '').trim();
        const pluginSlug = String(entry?.pluginSlug || '').trim();
        if (!key || !pluginSlug) return;
        // Page-scoped entries need the resolved document — PageDocPrefetcher owns them.
        if (!ThemePrefetchApiEntry.onEveryPage(entry, theme) && (entry?.variable || ThemePrefetchApiEntry.perPage(entry))) return;

        const query = new URLSearchParams(
          typeof entry.query === 'object' && entry.query !== null ? entry.query : {},
        );
        const apiPath = ServerApiPaths.buildPluginPath(pluginSlug, entry.path || '', query);
        const url = `${internalBase}${ApiVersionUtils.prefix()}${apiPath}`;
        const payload = await ThemeDataPrefetcher.fetchEntry(url, locale);
        if (payload !== undefined) results[key] = payload;
      }),
    );

    return results;
  }

  /**
   * Extracts LCP image URL from prefetched API data based on the `lcp` config
   * in each `prefetchApis` entry. Returns null when no match is found.
   *
   * Used by ThemeAssets to inject `<link rel="preload" as="image">` in `<head>`,
   * eliminating the resource load delay caused by waiting for JS to render.
   *
   * @example theme.json lcp config
   * ```json
   * "lcp": {
   *   "imagePath": "items.0.imageUrl",
   *   "urlTemplate": "{api}/plugins/content/img?src={value}&w={width}&q=60",
   *   "widths": [360, 520, 680, 800],
   *   "sizes": "(max-width: 48em) 100vw, (max-width: 62em) 92vw, 50vw"
   * }
   * ```
   *
   * `{api}` is the api prefix this deployment serves (`ApiVersionUtils.prefix()`), so a theme never spells
   * it — a literal `/api/...` template preloaded one URL while the page then requested another.
   */
  static extractLcpImageUrl(
    prefetchData: Record<string, unknown>,
    apis: ThemePrefetchApiEntry[],
    publicApiBase: string,
  ): ILcpImagePreload | null {
    for (const entry of apis) {
      const lcp = entry.lcp;
      if (!lcp?.imagePath || !lcp?.urlTemplate) continue;
      const data = prefetchData[entry.key];
      if (!data) continue;
      const rawValue = ThemeDataPrefetcher.getNestedValue(data, lcp.imagePath);
      if (!rawValue || typeof rawValue !== 'string') continue;

      // If rawValue is a full URL (e.g. http://api.internal/uploads/file.webp),
      // extract just the pathname so the encoded value matches what the browser
      // actually requests via the content image API.
      let uploadPath = rawValue;
      try {
        const parsed = new URL(rawValue);
        uploadPath = parsed.pathname;
      } catch {
        // not a full URL, use as-is
      }
      const encodedValue = encodeURIComponent(uploadPath);
      const buildUrl = (w: number): string => {
        const path = lcp.urlTemplate.replace('{api}', ApiVersionUtils.prefix()).replace('{value}', encodedValue).replace('{width}', String(w));
        return path.startsWith('http') ? path : `${publicApiBase}${path}`;
      };

      if (lcp.widths?.length) {
        const imageSrcSet = lcp.widths.map((w) => `${buildUrl(w)} ${w}w`).join(', ');
        const largest = lcp.widths[lcp.widths.length - 1];
        return { href: buildUrl(largest), imageSrcSet, imageSizes: lcp.sizes };
      }

      return { href: buildUrl(lcp.defaultWidth ?? 680) };
    }
    return null;
  }

  static safeSerialize(data: Record<string, unknown>): string {
    return JSON.stringify(data)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026');
  }

  private static getNestedValue(obj: unknown, path: string): unknown {
    return path.split('.').reduce((current: unknown, key: string) => {
      if (current === null || current === undefined) return undefined;
      if (Array.isArray(current)) {
        const idx = parseInt(key, 10);
        return !isNaN(idx) && idx >= 0 ? current[idx] : undefined;
      }
      if (typeof current === 'object') return (current as Record<string, unknown>)[key];
      return undefined;
    }, obj);
  }
}
