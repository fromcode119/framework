import { ApiVersionUtils, CoreServices, PluginManager, RequestSurfaceUtils } from '@fromcode119/core';
import { McpRouteUtils } from '@api/utils/mcp-route-utils';

/**
 * Holds a key an outside app obtained through the consent page to what the person approved.
 *
 * A key made by hand narrows only the TOOL surface (`McpTokenScopeMatcher`) and otherwise acts as its
 * owner everywhere — that is what the scope picker in Settings says. The consent page says more: "this
 * app may use <extension>", nothing else. So for an app key (`user.appScopes` set) every api request
 * must fall inside one of those scopes, and anything else is refused here, before any route runs:
 *
 * - the tool surface itself (the tool matcher narrows each call);
 * - an extension's own routes, `/plugins/<slug>/…`, when `<slug>.*` was approved;
 * - an extension's collections — `/collections/<collection>` or `/<slug>/<collection>` — when the
 *   collection belongs to an extension whose `<slug>.*` was approved.
 *
 * Everything else — accounts, settings, the platform's own collections, GraphQL — is refused. A scope
 * naming one tool opens that tool and no route: a route is not a tool.
 */
export class ScopedKeyRouteGate {
  constructor(private readonly manager: PluginManager) {}

  middleware() {
    return (req: any, res: any, next: any) => {
      const scopes: string[] | undefined = req?.user?.isApiKey ? req.user.appScopes : undefined;
      if (!Array.isArray(scopes) || this.allows(String(req.path || ''), scopes)) return next();
      res.status(403).json({ error: 'insufficient_scope', error_description: 'This app was not given access to this part of the site.' });
    };
  }

  allows(pathname: string, scopes: string[]): boolean {
    if (McpRouteUtils.isMcpPath(pathname)) return true;
    if (!RequestSurfaceUtils.isApiPath(pathname) && !pathname.startsWith(`${ApiVersionUtils.API_BASE_PATH}/`)) return false;
    const segments = ScopedKeyRouteGate.unversioned(pathname).split('/').filter(Boolean);
    const [first, second] = segments;
    const granted = (slug: string | null | undefined) => Boolean(slug) && scopes.includes(`${slug}.*`);
    if (first === 'plugins') return granted(second);
    if (first === 'collections') return Boolean(second) && granted(this.ownerOf(second));
    // `/<extension>/<collection>`: the collection router refuses a collection that is not that extension's.
    return Boolean(second) && granted(first) && this.manager.getPlugins().some((plugin) => plugin.manifest.slug === first);
  }

  private ownerOf(collection: string): string | null {
    const entry = this.manager.getCollection(collection)
      ?? this.manager.getCollection(CoreServices.getInstance().collectionIdentity.resolveRegisteredSlug(collection, this.manager.getCollections()) || '');
    return entry?.pluginSlug && entry.pluginSlug !== 'system' ? entry.pluginSlug : null;
  }

  /** The path below the api base and any version segment: `/api/v1/plugins/x` → `/plugins/x`. */
  private static unversioned(pathname: string): string {
    const base = ApiVersionUtils.API_BASE_PATH;
    const rest = pathname.startsWith(`${base}/`) ? pathname.slice(base.length) : pathname;
    return rest.replace(/^\/v\d+(?=\/)/, '');
  }
}
