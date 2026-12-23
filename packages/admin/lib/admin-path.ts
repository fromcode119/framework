// Deep imports, not the barrels: this module is reachable from the MIDDLEWARE graph, and reactor's
// main barrel exports the `Reactor` class component (plus react-dom) while core's `client` barrel
// re-exports enums that import it — React refuses either in a server graph.
import { Platform } from '@fromcode119/react-class-components/lang';
import { AdminScopeHeaderConstants } from '@fromcode119/core/constants/admin-scope-header.constants';
import { RouteConstants } from '@fromcode119/core/constants/route.constants';
import { ApplicationUrlUtils } from '@fromcode119/core/utils/application-url-utils';
import { ConsoleMountUtils } from '@fromcode119/core/utils/console-mount-utils';

/**
 * Admin path resolution utilities.
 *
 * @example
 * AdminPathUtils.basePath()                        // "/admin"
 * AdminPathUtils.stripBase('/admin/plugins')       // "/plugins"
 * AdminPathUtils.toAdminPath('/settings')          // "/admin/settings"
 */
export class AdminPathUtils {
  private static readonly RAW_ADMIN_BASE_PATH = process.env.NEXT_PUBLIC_ADMIN_BASE_PATH || '';

  static basePath(): string {
    const configured = ApplicationUrlUtils.readAppBasePathFromEnvironment(ApplicationUrlUtils.ADMIN_APP)
      || AdminPathUtils.normalizeBasePath(AdminPathUtils.RAW_ADMIN_BASE_PATH);
    if (configured) return configured;
    return AdminPathUtils.inferAdminBasePathFromWindow();
  }

  static stripBase(pathname: string): string {
    const safe = pathname || '/';
    const base = AdminPathUtils.basePath();
    if (!base) return safe;
    if (safe === base) return '/';
    if (safe.startsWith(`${base}/`)) return safe.slice(base.length) || '/';
    return safe;
  }

  static resolveCatchAll(pathSegments: string[]): { pathname: string; segments: string[] } {
    const segs = Array.isArray(pathSegments) ? pathSegments.filter(Boolean) : [];
    const rawPathname = `/${segs.join('/')}`;
    const normalizedPathname = AdminPathUtils.stripBase(rawPathname);
    const normalizedSegments = normalizedPathname.split('/').filter(Boolean);
    const segments = normalizedSegments.length > 0 ? normalizedSegments : segs;
    return { pathname: `/${segments.join('/')}`, segments };
  }

  static toAdminPath(path: string): string {
    const safeInput = path || '/';
    const queryIndex = safeInput.indexOf('?');
    const hashIndex = safeInput.indexOf('#');
    let splitIndex = -1;
    if (queryIndex >= 0 && hashIndex >= 0) {
      splitIndex = Math.min(queryIndex, hashIndex);
    } else {
      splitIndex = Math.max(queryIndex, hashIndex);
    }
    const rawPath = splitIndex >= 0 ? safeInput.slice(0, splitIndex) : safeInput;
    const suffix = splitIndex >= 0 ? safeInput.slice(splitIndex) : '';
    const normalizedPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    const base = AdminPathUtils.basePath();
    if (!base) return `${normalizedPath}${suffix}`;
    if (normalizedPath === '/') return `${base}/${suffix}`;
    return `${base}${normalizedPath}${suffix}`;
  }

  /**
   * `path` as the BROWSER must request it, for anything the router does not carry: a `fetch`, a
   * service worker scope, `history.pushState`, a plain `<a href>`, `location.assign`. On a console
   * mounted at a site's console path that is the admin path under the mount; elsewhere it is
   * `toAdminPath`. Idempotent. Pass `mount` where there is no document to read it from (a server
   * render reads it from the request — see `ConsoleMountContext`).
   */
  static toBrowserPath(path: string, mount: string = ConsoleMountUtils.current()): string {
    return ConsoleMountUtils.prefix(AdminPathUtils.toAdminPath(path), mount);
  }

  /** `path` among the site's own pages, whichever kind of page asks. Also where the console's files are served. */
  static toSitePath(path: string, mount: string = ConsoleMountUtils.current()): string {
    return AdminPathUtils.toBrowserPath(path, AdminScopeHeaderConstants.siteMount(mount));
  }

  /** `path` among the platform's pages, whichever kind of page asks. */
  static toPlatformPath(path: string, mount: string = ConsoleMountUtils.current()): string {
    return AdminPathUtils.toBrowserPath(path, AdminScopeHeaderConstants.platformMount(mount));
  }

  /** Whether the open page is one of the platform's. */
  static isPlatformPage(mount: string = ConsoleMountUtils.current()): boolean {
    return AdminScopeHeaderConstants.isPlatformMount(mount);
  }

  /**
   * The scope the console's service worker registers for: the console root as the browser sees it,
   * ending in `/`. A worker may not claim more than its script's directory, and a bare `/backend`
   * would also match a storefront's `/backend-sale`.
   */
  static workerScope(mount: string = ConsoleMountUtils.current()): string {
    const root = AdminPathUtils.toSitePath('/', mount);
    return root.endsWith('/') ? root : `${root}/`;
  }

  /** The admin route a browser pathname names: the mount, then the base path, taken off. */
  static fromBrowserPath(pathname: string, mount: string = ConsoleMountUtils.current()): string {
    return AdminPathUtils.stripBase(ConsoleMountUtils.strip(pathname || '/', mount));
  }

  // ---------------------------------------------------------------------------
  // Private static helpers (implementation details — not part of public API)
  // ---------------------------------------------------------------------------

  private static normalizeBasePath(value: string): string {
    if (!value || value === '/') return '';
    const withLeadingSlash = value.startsWith('/') ? value : `/${value}`;
    return withLeadingSlash.replace(/\/+$/, '');
  }

  private static inferAdminBasePathFromWindow(): string {
    if (!Platform.isBrowser) return '';
    const pathname = ConsoleMountUtils.strip(window.location.pathname || '');
    // Use centralized constant instead of hardcoded string
    const defaultBase = RouteConstants.SEGMENTS.ADMIN_BASE;
    if (pathname === defaultBase || pathname.startsWith(`${defaultBase}/`)) return defaultBase;
    return '';
  }
}