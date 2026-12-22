import { IApiAccessDescriptor } from '@core/plugin/context/interfaces/api-access-descriptor.interface';
import { AccessLevel } from '@core/plugin/context/enums/access-level.enum';
import { ApiPathUtils } from '@core/api/api-path-utils';

/**
 * The plugin routes that answer on a site not open to visitors yet — a private site, or a workspace,
 * which has no storefront at all.
 *
 * Such a site refuses every visitor request (`SiteVisibilityGate`), and that is right for its content.
 * But some addresses exist to be reached by people OUTSIDE the site: a link sent to someone in a
 * message, a provider's return to the site. Refusing those breaks something the site's own operator
 * sent out, while protecting nothing, because they show none of the site's content.
 *
 * A route says so itself, `{ access: AccessLevel.PUBLIC, whilePrivate: true }`. A public GET may, and so may a
 * public POST that names one thing in its path (`/quotes/:token/yes`): the answer to a link that was sent. A
 * route that needs a signed-in person is answered for that person anyway, and any other write would let a
 * stranger change a site nobody may see. The gate exempts exactly the declared paths, matched segment by
 * segment, and nothing beside them.
 */
export class PluginOpenRoutes {
  /** `<method> /<slug>/<path>` as registered, by its pattern of segments. */
  private static readonly routes = new Map<string, RegExp>();

  /** Refuses a declaration the rules above do not allow; records one they do. `fullPath` is `/<slug>/<path>`. */
  static register(slug: string, fullPath: string, descriptor: IApiAccessDescriptor | undefined, method: string): void {
    if (descriptor?.whilePrivate !== true) return;
    const answers = method === 'get' || (method === 'post' && fullPath.includes('/:'));
    if (!answers || descriptor.access !== AccessLevel.PUBLIC) {
      throw new Error(`Conflict: Plugin "${slug}" declared ${method.toUpperCase()} ${fullPath} { whilePrivate: true } — only a public GET, or a public POST with a parameter in its path, may answer on a site that is not open to visitors.`);
    }
    PluginOpenRoutes.routes.set(`${method} ${fullPath.toLowerCase()}`, PluginOpenRoutes.pattern(fullPath));
  }

  /**
   * Whether this request addresses a declared route: a GET to `<plugins base>/<slug>/<path>`, or a HEAD —
   * the same read without its body, which an app or a link check sends before opening the link. Refusing
   * it answered "site not open" for a link that opens fine.
   */
  static isOpen(method: string, rawPath: string): boolean {
    const verb = String(method || '').toUpperCase();
    const asked = verb === 'HEAD' ? 'get' : verb.toLowerCase();
    if ((asked !== 'get' && asked !== 'post') || PluginOpenRoutes.routes.size === 0) return false;
    const base = ApiPathUtils.pluginPath('').replace(/\/+$/, '').toLowerCase();
    const path = String(rawPath || '').split('?')[0].toLowerCase();
    if (!path.startsWith(`${base}/`)) return false;
    const rest = path.slice(base.length);
    for (const [route, pattern] of PluginOpenRoutes.routes) if (route.startsWith(`${asked} `) && pattern.test(rest)) return true;
    return false;
  }

  /** A route's path as a whole-path match: a `:name` segment is any one segment, every other one itself. */
  private static pattern(fullPath: string): RegExp {
    const segments = fullPath.toLowerCase().split('/').filter(Boolean)
      .map((segment) => (segment.startsWith(':') ? '[^/]+' : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    return new RegExp(`^/${segments.join('/')}/?$`);
  }
}
