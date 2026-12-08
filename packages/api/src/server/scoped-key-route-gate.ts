import { ApiVersionUtils, CoreServices, PluginManager, RouteConstants } from '@fromcode119/core';
import { McpRouteUtils } from '@api/utils/mcp-route-utils';

/**
 * Holds a key an outside app obtained through the consent page to what the person approved.
 *
 * A key made by hand narrows only the TOOL surface (`McpTokenScopeMatcher`) and otherwise acts as its
 * owner everywhere — that is what the scope picker in Settings says. The consent page says more: "this
 * app may use <extension>", nothing else. So for an app key (`user.appScopes` set) every request must
 * fall inside one of those scopes, and anything else is refused here, before any route runs:
 *
 * - the tool surface itself, at its exact mount (the tool matcher narrows each call);
 * - an extension's OWN routes, `/plugins/<slug>/…`, when `<slug>.*` was approved — never the
 *   platform's management routes for that extension (toggle, config, settings, delete, …), which are
 *   derived from the route constants so a new one is refused the day it is added;
 * - an extension's collections — `/collections/<collection>` or `/<slug>/<collection>` — when the
 *   collection belongs to an extension whose `<slug>.*` was approved.
 *
 * Everything else — accounts, settings, the platform's own collections, GraphQL — is refused. A scope
 * naming one tool opens that tool and no route: a route is not a tool.
 */
export class ScopedKeyRouteGate {
  /** First segment after `/:slug` of every platform route about an extension (`/:slug/toggle` → `toggle`). */
  private static readonly MANAGEMENT = new Set(Object.values(RouteConstants.SEGMENTS as Record<string, unknown>)
    .map((segment) => String(segment))
    .filter((segment) => segment.startsWith('/:slug/'))
    .map((segment) => segment.split('/')[2])
    .filter((segment) => segment && !segment.startsWith(':') && segment !== 'ui'));

  constructor(private readonly manager: PluginManager) {}

  middleware() {
    return (req: any, res: any, next: any) => {
      const scopes: string[] | undefined = req?.user?.isApiKey ? req.user.appScopes : undefined;
      if (!Array.isArray(scopes) || this.allows(String(req.path || ''), scopes)) return next();
      res.status(403).json({ error: 'insufficient_scope', error_description: 'This app was not given access to this part of the site.' });
    };
  }

  allows(rawPath: string, scopes: string[]): boolean {
    // Express matches routes without regard to case (`/plugins/x/TOGGLE` reaches `/:slug/toggle`), so
    // the gate must not regard it either, or a case change would walk past the refusals below.
    const pathname = rawPath.toLowerCase();
    const base = ApiVersionUtils.API_BASE_PATH.toLowerCase();
    if (McpRouteUtils.isTokenRoute(pathname)) return true;
    if (!pathname.startsWith(`${base}/`)) return false;
    const path = pathname.slice(base.length).replace(/^\/v\d+(?=\/)/, '');

    const [first, second, third] = path.split('/').filter(Boolean);
    const granted = (slug: string | null | undefined) => Boolean(slug) && scopes.includes(`${slug}.*`);
    if (first === 'plugins') return granted(second) && Boolean(third) && !ScopedKeyRouteGate.MANAGEMENT.has(third);
    if (first === 'collections') return Boolean(second) && granted(this.ownerOf(second));
    // `/<extension>/<collection>`: the collection router refuses a collection that is not that extension's.
    return Boolean(second) && granted(first) && this.manager.getPlugins().some((plugin) => plugin.manifest.slug === first);
  }

  private ownerOf(collection: string): string | null {
    const entry = this.manager.getCollection(collection)
      ?? this.manager.getCollection(CoreServices.getInstance().collectionIdentity.resolveRegisteredSlug(collection, this.manager.getCollections()) || '');
    return entry?.pluginSlug && entry.pluginSlug !== 'system' ? entry.pluginSlug : null;
  }
}
