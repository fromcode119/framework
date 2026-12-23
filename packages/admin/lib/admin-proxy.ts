import { NextResponse } from 'next/server';
import { NextRequest } from 'next/server';
// Deep imports, not core's `client` barrel: this is MIDDLEWARE. The barrel re-exports core's enums,
// which import reactor's barrel, which exports the `Reactor` class component and react-dom — and React
// refuses a class component in a server graph, so one barrel import 500s every admin request. Both
// modules below are React-free.
import { ApplicationUrlUtils } from '@fromcode119/core/utils/application-url-utils';
import { AdminIndexingPolicy } from '@/lib/admin-indexing-policy';
import { AdminScopeHeaderConstants } from '@fromcode119/core/constants/admin-scope-header.constants';
import { ConsoleMountConstants } from '@fromcode119/core/constants/console-mount.constants';
import { ConsoleMountUtils } from '@fromcode119/core/utils/console-mount-utils';
import { CookieConstants } from '@fromcode119/core/constants/cookie.constants';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminContentSecurityPolicy } from '@/lib/admin-content-security-policy';

/**
 * AdminProxy - Business logic for admin authentication middleware
 * Handles admin access verification and path normalization
 */
export class AdminProxy {
  static handle(request: NextRequest): NextResponse {
    const token = request.cookies.get(CookieConstants.AUTH_TOKEN)?.value;
    const basePath = AdminProxy.resolveBasePath(request);
    const requested = AdminProxy.stripBasePath(request.nextUrl.pathname, basePath);
    // The platform's pages are the console's own routes under an address of their own; the page is told
    // where it stands the way a mounted console is (`ConsoleMountConstants`), so every link it writes stays there.
    const platformRoute = AdminProxy.platformRoute(requested);
    const pathname = platformRoute ?? requested;
    const publicAuthRoutes = new Set<string>(AdminConstants.ROUTES.AUTH.PUBLIC as readonly string[]);

    const redirectTo = (route: string): NextResponse => {
      const url = request.nextUrl.clone();
      // In Next middleware, pathname must be basePath-relative.
      // Setting "/admin/..." when basePath="/admin" would cause "/admin/admin/...".
      url.pathname = route.startsWith('/') ? route : `/${route}`;
      url.search = '';
      return AdminProxy.applyNoStoreHeaders(NextResponse.redirect(url));
    };

    // One nonce per page: Next reads the policy from the REQUEST to stamp its own scripts, and the
    // browser enforces the one on the response (`AdminContentSecurityPolicy`).
    const policy = AdminContentSecurityPolicy.header(AdminContentSecurityPolicy.nonce(), process.env.NODE_ENV !== 'production');
    const pass = (): NextResponse => {
      const headers = new Headers(request.headers);
      headers.set(AdminContentSecurityPolicy.HEADER, policy);
      let response: NextResponse;
      if (platformRoute === null) {
        response = NextResponse.next({ request: { headers } });
      } else {
        headers.set(ConsoleMountConstants.HEADER, AdminScopeHeaderConstants.platformMount(ConsoleMountUtils.sanitize(headers.get(ConsoleMountConstants.HEADER))));
        const url = request.nextUrl.clone();
        url.pathname = platformRoute;
        response = NextResponse.rewrite(url, { request: { headers } });
      }
      response.headers.set(AdminContentSecurityPolicy.HEADER, policy);
      // The api's rule (SecurityHeadersMiddleware): HTTPS in production only, never subdomains.
      const https = request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
      if (process.env.NODE_ENV === 'production' && https) response.headers.set('Strict-Transport-Security', 'max-age=31536000');
      return AdminProxy.applyNoStoreHeaders(response);
    };

    // Signing in and setting up are never the platform's pages: the console opens on a site afterwards.
    if (platformRoute !== null && (pathname === AdminConstants.ROUTES.AUTH.SETUP || publicAuthRoutes.has(pathname))) {
      return redirectTo(pathname);
    }

    // Allow setup page always to prevent loops during fresh installs
    if (pathname === AdminConstants.ROUTES.AUTH.SETUP) {
      return pass();
    }

    // If no token and not on a public auth page, redirect to login
    if (!token && !publicAuthRoutes.has(pathname)) {
      return redirectTo(AdminConstants.ROUTES.AUTH.LOGIN);
    }

    // Keep login reachable even when a stale/invalid token cookie exists.
    // The client auth flow decides whether to continue to dashboard or prompt re-auth.
    if (pathname === AdminConstants.ROUTES.AUTH.LOGIN) {
      return pass();
    }

    return pass();
  }

  /** The console route a platform address names (`/platform/settings/updates` → `/settings/updates`), or null. */
  private static platformRoute(pathname: string): string | null {
    const root = AdminScopeHeaderConstants.PATH;
    if (pathname === root) return '/';
    return pathname.startsWith(`${root}/`) ? pathname.slice(root.length) : null;
  }

  private static applyNoStoreHeaders(response: NextResponse): NextResponse {
    // Every response the console serves passes through here, which is why the crawler instruction
    // goes here too: the admin previously said NOTHING to a crawler — no robots.txt, no header, no
    // meta — so it was indexable by omission. `robots.txt` asks a crawler not to fetch; this tells
    // one that already has the page not to index it, which is the case a pasted link creates.
    if (AdminIndexingPolicy.refusedSynchronously()) {
      response.headers.set('X-Robots-Tag', AdminIndexingPolicy.REFUSE);
    }
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    response.headers.set('Pragma', 'no-cache');
    response.headers.set('Expires', '0');
    response.headers.set('Surrogate-Control', 'no-store');
    return response;
  }

  private static normalizeBasePath(value: string): string {
    if (!value || value === '/') return '';
    const withLeadingSlash = value.startsWith('/') ? value : `/${value}`;
    return withLeadingSlash.replace(/\/+$|\/+$/g, '').replace(/\/+/g, '/');
  }

  private static resolveBasePath(request: NextRequest): string {
    const envBasePath = ApplicationUrlUtils.readAppBasePathFromEnvironment(ApplicationUrlUtils.ADMIN_APP)
      || AdminProxy.normalizeBasePath(process.env.NEXT_PUBLIC_ADMIN_BASE_PATH || '');
    if (envBasePath) return envBasePath;

    const configuredBasePath = AdminProxy.normalizeBasePath(request.nextUrl.basePath || '');
    if (configuredBasePath) return configuredBasePath;

    const rawPathname = request.nextUrl.pathname || '';
    if (rawPathname === AdminConstants.ROUTES.ADMIN.BASE || rawPathname.startsWith(`${AdminConstants.ROUTES.ADMIN.BASE}/`)) {
      return AdminConstants.ROUTES.ADMIN.BASE;
    }

    return '';
  }

  private static stripBasePath(pathname: string, basePath: string): string {
    if (!basePath) return pathname || '/';
    if (pathname === basePath) return '/';
    if (pathname.startsWith(`${basePath}/`)) {
      return pathname.slice(basePath.length) || '/';
    }
    return pathname || '/';
  }
}
