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
 *
 * The same holds for the hand-over into a workspace's console from the site that sold it
 * (`WorkspaceConsoleHandoff`): a navigation from that site, carrying a one-time key, whose whole purpose
 * is to sign the account in to the console. Read as a visitor it minted a visitor's session, which the
 * console on that host does not read, so the person landed on its sign-in page after all.
 */
export class PlatformHandoffReturnUtils {
  /** The query parameter the handoff travels in. */
  static readonly PARAM = 'handoff';
  /** The query parameter the workspace-console key travels in. */
  static readonly CONSOLE_KEY_PARAM = 'token';
  /** The shape `PluginPlatformHandoffs.park` issues: 32 random bytes, hex. Anything else is not a return. */
  private static readonly SHAPE = /^[a-f0-9]{64}$/;

  /**
   * Narrow on purpose: a browser navigation (GET) to a plugin route with a handoff of the issued shape.
   * Being read as the console unlocks nothing by itself — a console request binds a site only for a
   * signed-in member of it — but nothing wider than the return itself needs to be read that way.
   */
  static matches(requestLike: { method?: unknown; originalUrl?: unknown; url?: unknown }): boolean {
    const url = PlatformHandoffReturnUtils.navigation(requestLike);
    if (!url) return false;
    const path = PlatformHandoffReturnUtils.path(url);
    if (path === SystemApiPaths.ALL.AUTH.WORKSPACE_CONSOLE_ENTER) return PlatformHandoffReturnUtils.isConsoleKey(url);
    if (!PlatformHandoffReturnUtils.SHAPE.test(url.searchParams.get(PlatformHandoffReturnUtils.PARAM) ?? '')) return false;
    return RequestSurfaceHelper.hasPathPrefix(path, SystemApiPaths.ALL.PLUGINS.BASE);
  }

  /**
   * The workspace-console entry: console traffic that still has to find its site by the HOST. Nobody is
   * signed in there yet, so the console's usual source (the session) names no site, and the key it
   * carries belongs to the workspace this host serves.
   */
  static isWorkspaceConsoleEntry(requestLike: { method?: unknown; originalUrl?: unknown; url?: unknown }): boolean {
    const url = PlatformHandoffReturnUtils.navigation(requestLike);
    return Boolean(url && PlatformHandoffReturnUtils.path(url) === SystemApiPaths.ALL.AUTH.WORKSPACE_CONSOLE_ENTER && PlatformHandoffReturnUtils.isConsoleKey(url));
  }

  /** A browser navigation (GET/HEAD) parsed, or null. */
  private static navigation(requestLike: { method?: unknown; originalUrl?: unknown; url?: unknown }): URL | null {
    const method = String(requestLike.method ?? 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') return null;
    const raw = String(requestLike.originalUrl || requestLike.url || '');
    if (!raw) return null;
    try {
      return new URL(raw, 'http://request.local');
    } catch {
      return null;
    }
  }

  private static path(url: URL): string {
    return RequestSurfaceHelper.stripApiVersionPrefix(RequestSurfaceHelper.normalizePathname(url.pathname));
  }

  private static isConsoleKey(url: URL): boolean {
    return PlatformHandoffReturnUtils.SHAPE.test(url.searchParams.get(PlatformHandoffReturnUtils.CONSOLE_KEY_PARAM) ?? '');
  }
}
