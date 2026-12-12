import { ApiPathUtils, ApiVersionUtils, ExtensionShortPaths, GatewayTarget, RequestSurfaceUtils, TenantRouteMap } from '@fromcode119/core';

/**
 * A host DECLARED to be the api serves the api at its root.
 *
 * `api.example.com/plugins/x/webhook` is the api's `/api/plugins/x/webhook`: on a host that is the api
 * and nothing else, the api's own base path in front of every address only repeats the hostname. The
 * api itself still mounts everything under its base path, so the gateway puts it back on the way in
 * and the api sees exactly the request it always saw — tenancy, CSRF and the exempt routes included.
 *
 * Only the api HOST. A console or a storefront reaches the api on its own origin under the base path,
 * because there the bare roots (`/plugins/<slug>/settings`, `/media`) are the app's pages. And a path
 * that already names the api — the base path itself, the public uploads, extension assets — passes
 * unchanged, so every client that calls `api.example.com/api/...` today keeps working.
 *
 * An api host the operator bound to ONE extension (Sites -> site -> "What each host serves") answers
 * that extension at its root: `api.product.com/tasks/1` reaches the api as `/api/plugins/<slug>/tasks/1`.
 * The paths that already name the api still pass unchanged, so `api.product.com/api/...` keeps working,
 * and so does every OTHER extension's address under `/plugins/<slug>/` (`api.product.com/plugins/y/webhooks/z`
 * is the api's `/api/plugins/y/webhooks/z`, exactly as on an unbound api host): binding one extension to the
 * root must not take the api host away from the rest, such as a payment provider's notifications.
 *
 * On ANY routed host, a short address an extension claims (`/r/<code>`, see ExtensionShortPaths) becomes
 * that extension's own api path, which every host hands to the api — with the Host unchanged, so the api
 * resolves the same site the long address would.
 */
export class GatewayApiHostPath {
  static upstream(map: TenantRouteMap | null, host: string, url: string): string {
    if (!map || map.setup) return url;
    const short = map.resolve(host) ? ExtensionShortPaths.upstream(map.shortPaths, url) : null;
    if (short) return short;
    const route = map.resolve(host);
    if (route?.target.value !== GatewayTarget.API.value) return url;
    if (RequestSurfaceUtils.isApiPathOnAppHost(url)) return url;
    if (route.rootPlugin && !GatewayApiHostPath.namesAnExtension(url)) return GatewayApiHostPath.boundUpstream(route.rootPlugin, url);
    return `${ApiVersionUtils.API_BASE_PATH}${url.startsWith('/') ? url : `/${url}`}`;
  }

  /**
   * Whether `url` is the extension api path a claimed short address became (`/r/abc` ->
   * `/api/plugins/<the claiming slug>/r/abc`): what a host that answers short addresses only may serve.
   */
  static isShortUpstream(map: TenantRouteMap, url: string): boolean {
    const prefix = `${ApiPathUtils.pluginPath('')}/`;
    const value = String(url ?? '');
    if (!value.startsWith(prefix)) return false;
    const [, slug = '', segment = ''] = /^([^/?#]+)\/([a-z]{1,2})(?:[/?#]|$)/.exec(value.slice(prefix.length)) ?? [];
    return Boolean(slug) && map.shortPaths[segment] === slug;
  }

  /** Whether `url` addresses an extension by slug (`/plugins/<slug>/...`), as on an unbound api host. */
  private static namesAnExtension(url: string): boolean {
    return /^\/plugins\/[^/?#]+(?:[/?#]|$)/.test(url);
  }

  /** The bound extension's own api path for `url`, with the query string carried over untouched. */
  private static boundUpstream(slug: string, url: string): string {
    const match = /^([^?#]*)(\?.*)?$/.exec(url);
    const path = match?.[1] ?? '';
    return `${ApiPathUtils.pluginPath(slug, path)}${match?.[2] ?? ''}`;
  }
}
