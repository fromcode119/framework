import { RequestSurfaceHelper } from '@core/request-surface-helper';
import { SystemApiPaths } from '@core/constants/system-api-paths.constants';

/**
 * The browser coming back from a provider's dialog to finish a platform connection: a plugin route
 * carrying the one-time handoff (`context.platform.complete`).
 *
 * Only a signed-in operator on a console can mint the link that ends here, so it is console traffic —
 * yet it is a top-level navigation that left the console, so it carries neither the console's client
 * header nor its Referer. On a console at the root of a workspace's own host nothing else marks it:
 * read as a visitor, it was refused by a private site's gate and, past that, looked for the visitor's
 * session instead of the operator's. It grants nothing on its own: the handoff still has to belong to
 * this site and to the account signed in here.
 */
export class PlatformHandoffReturnUtils {
  /** The query parameter the handoff travels in. */
  static readonly PARAM = 'handoff';
  /** The shape `PluginPlatformHandoffs.park` issues: 32 random bytes, hex. Anything else is not a return. */
  private static readonly SHAPE = /^[a-f0-9]{64}$/;

  /**
   * Narrow on purpose: a browser navigation (GET) to a plugin route with a handoff of the issued shape.
   * Being read as the console unlocks nothing by itself — a console request binds a site only for a
   * signed-in member of it — but nothing wider than the return itself needs to be read that way.
   */
  static matches(requestLike: { method?: unknown; originalUrl?: unknown; url?: unknown }): boolean {
    const method = String(requestLike.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return false;
    const raw = String(requestLike.originalUrl || requestLike.url || '');
    if (!raw) return false;
    let url: URL;
    try {
      url = new URL(raw, 'http://request.local');
    } catch {
      return false;
    }
    if (!PlatformHandoffReturnUtils.SHAPE.test(url.searchParams.get(PlatformHandoffReturnUtils.PARAM) ?? '')) return false;
    const path = RequestSurfaceHelper.stripApiVersionPrefix(RequestSurfaceHelper.normalizePathname(url.pathname));
    return RequestSurfaceHelper.hasPathPrefix(path, SystemApiPaths.ALL.PLUGINS.BASE);
  }
}
