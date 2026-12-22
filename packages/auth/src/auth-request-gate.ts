import { CookieConstants, Logger, RequestSurfaceUtils, RouteConstants } from '@fromcode119/core';
import { IUser } from '@auth/interfaces/user.interface';
import { IApiKeyValidator } from '@auth/interfaces/api-key-validator.interface';
import { UserPermissionChecker } from '@auth/permission-checker';
import { InspectorAccess } from '@auth/inspector-access';
import { StorefrontVisitorUser } from '@auth/storefront-visitor-user';
import { ISessionValidator } from '@auth/interfaces/session-validator.interface';

/**
 * What every incoming request has to get past: identify the caller, then decide if they may.
 *
 * FAIL-CLOSED by construction. A request with no token, an unreadable token, a token for another
 * tenant, or a permission checker that has not been wired yet all end the same way — refused. There
 * is no branch here that lets a request through because something was missing, which is the property
 * that makes `context.auth.guard()` safe for a plugin to call directly.
 *
 * A token failure is logged SELECTIVELY: a browser hitting a public page without a session is not an
 * incident, and logging it drowns the ones that are.
 *
 * Split out of `AuthManager` (382 lines), which owns tokens, hashing and the validators this asks.
 */
export class AuthRequestGate {
  constructor(
    private readonly logger: any,
    private readonly verifyToken: (token: string, expected?: { tenantId?: string }) => Promise<IUser>,
    private readonly applyTenantRoles: (user: any, tenantId: string) => Promise<any>,
    private readonly apiKeyValidator: () => IApiKeyValidator | null,
    private readonly permissionChecker: () => UserPermissionChecker | null,
  ) {}

  middleware() {
    return async (req: any, res: any, next: any) => {
      const tokenCandidates: string[] = [];
      const sessionCookieNames = this.getSessionCookieNames(req);

      // API keys are accepted via the x-api-key header ONLY. Query-string keys
      // leak into access logs, proxies, browser history and Referer headers.
      const apiKey = req.headers?.['x-api-key'];
      if (apiKey && this.apiKeyValidator()) {
        try {
          const user = await this.apiKeyValidator()!(String(apiKey), req);
          if (user) {
            // With the owner's roles on the site this request acts on, as a signed-in request gets them.
            req.user = { ...(await this.applyTenantRoles(user, String(req.tenantId ?? '').trim())), isApiKey: true };
            return next();
          }
        } catch (e) {
          this.logger.error(`API Key validation failed: ${e}`);
        }
      }

      // In admin-ui context, skip Bearer tokens. Admin requests authenticate exclusively via the
      // fc_token session cookie. Accepting a Bearer here can cause 403 when a frontend userToken
      // (non-admin JWT) arrives alongside X-Framework-Client: admin-ui from the visual editor.
      const isAdminCtx = this.isAdminRequestContext(req);
      const authHeader = req.headers.authorization;
      let bearer = '';
      if (!isAdminCtx && !req.consoleAccountSessionTenant && authHeader && authHeader.startsWith('Bearer ')) {
        const t = authHeader.split(' ')[1];
        if (t && t !== 'undefined' && t !== 'null') {
          tokenCandidates.push(t);
          bearer = t;
        }
      }

      if (req.headers.cookie) {
        const rawCookies = String(req.headers.cookie).split(';');
        rawCookies.forEach((c) => {
          const parts = c.trim().split('=');
          if (parts.length >= 2) {
            const name = parts[0].trim();
            const value = parts.slice(1).join('=').trim();
            if (sessionCookieNames.includes(name) && value && value !== 'undefined' && value !== 'null') {
              tokenCandidates.push(value);
            }
          }
        });
      }

      sessionCookieNames.forEach((cookieName) => {
        if (!req.cookies?.[cookieName]) {
          return;
        }

        if (Array.isArray(req.cookies[cookieName])) {
          req.cookies[cookieName].forEach((t: string) => {
            if (t && !tokenCandidates.includes(t)) tokenCandidates.push(t);
          });
          return;
        }

        if (typeof req.cookies[cookieName] === 'string' && !tokenCandidates.includes(req.cookies[cookieName])) {
          tokenCandidates.push(req.cookies[cookieName]);
        }
      });

      let hasExpiredToken = false;
      for (const t of tokenCandidates) {
        try {
          // Tenant resolution runs before authentication and publishes the tenant selected by the
          // host / admin session / API-key gate on the request. Bind the signed session to that exact
          // tenant here. Without this comparison a tenant-A admin token presented as a frontend Bearer
          // token could be replayed while the request itself was scoped to tenant B; downstream role
          // guards saw only `admin` and the database correctly served the *request* tenant.
          const tenantId = String(req.tenantId ?? '').trim();
          // A customers' console session acting on its site's account is the console's own: bound to its workspace.
          // A plugin's own page acts on the site it is open on, with a session that may be in another site.
          const page = isAdminCtx ? req.pluginPageSession : null;
          const expected = page ? page.tenantId : req.consoleAccountSessionTenant ? String(req.consoleAccountSessionTenant) : tenantId;
          const user = await this.verifyToken(t, expected ? { tenantId: expected } : {});
          if (page && String(user?.id ?? '') !== page.userId) throw new Error('Session belongs to another account');
          if (user) {
            const scoped = await this.applyTenantRoles(user, tenantId);
            const signedIn = page ? AuthRequestGate.onPageSite(scoped, tenantId) : scoped;
            // The storefront's own cookie: the site is seen as a visitor sees it (`StorefrontVisitorUser`).
            req.user = !isAdminCtx && t !== bearer ? StorefrontVisitorUser.of(signedIn, req) : signedIn;
            this.logger.debug(`Session validated for ${req.url || 'unknown'}`);
            break;
          }
        } catch (err: any) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('expired')) {
            hasExpiredToken = true;
          }
          this.logger.debug(`Token candidate failed: ${msg}`);
        }
      }

      // A read-only inspector reads as an administrator and writes nothing — decided here, once, for
      // every route (see InspectorAccess).
      const inspectorRefusal = InspectorAccess.apply(req);
      if (inspectorRefusal) return res.status(inspectorRefusal.status).json(inspectorRefusal.body);

      if (tokenCandidates.length > 0 && !req.user) {
        if (this.shouldLogTokenFailure(req.url)) {
          this.logger.warn(`All ${tokenCandidates.length} token candidates failed for ${req.url}`);
        }

        if (hasExpiredToken && res.clearCookie) {
          this.logger.info(`Expired token detected for ${req.url}. Clearing this surface's session cookie.`);

          const isProd = process.env.NODE_ENV === 'production';
          const isHttps = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' || req.get('x-forwarded-port') === '443';

          const baseOptions: any = {
            path: '/',
            httpOnly: true,
            secure: isProd && isHttps,
            sameSite: 'lax'
          };

          // ONLY this surface's session cookie. Admin (`fc_token`) and storefront (`userToken`) are
          // deliberately separate sessions so one person can be an admin in one tab and a customer in
          // another; clearing both meant a storefront token aging out silently killed the admin session,
          // which the operator experiences as "I clicked something and it logged me out".
          //
          // `fc_csrf` is deliberately NOT cleared: it is a single shared, identity-free token that the
          // CSRF middleware regenerates on the next status/health GET, so clearing it here only breaks
          // the OTHER surface's in-flight writes.
          let domain = process.env.COOKIE_DOMAIN;
          if (!domain && req.hostname && req.hostname.includes('.') && !req.hostname.match(/^\d+\.\d+\.\d+\.\d+$/) && req.hostname !== 'localhost') {
            const parts = req.hostname.split('.');
            if (parts.length >= 2) {
              domain = '.' + parts.slice(-2).join('.');
            }
          }

          for (const cookieName of sessionCookieNames) {
            // The storefront token is readable by its client, the admin token is httpOnly.
            const httpOnly = cookieName !== CookieConstants.CLIENT_AUTH_TOKEN;
            res.clearCookie(cookieName, { ...baseOptions, httpOnly });
            if (domain) {
              res.clearCookie(cookieName, { ...baseOptions, domain, httpOnly });
            }
          }
        }
      }

      next();
    };
  }

  /**
   * The account as the page's site knows it. Its roles there were just resolved; what the token carried
   * for the site it was minted in — the permissions, the site-admin mark — says nothing about this one.
   */
  private static onPageSite(user: any, tenantId: string): any {
    const { permissions, siteAdmin, ...account } = user;
    void permissions; void siteAdmin;
    return { ...account, tenantId };
  }

  getSessionCookieNames(req: any): string[] {
    return this.isAdminRequestContext(req) || req?.consoleAccountSessionTenant ? [CookieConstants.AUTH_TOKEN] : [CookieConstants.CLIENT_AUTH_TOKEN];
  }

  isAdminRequestContext(req: any): boolean {
    return RequestSurfaceUtils.isAdminRequestContext(req);
  }

  shouldLogTokenFailure(requestUrl: unknown): boolean {
    const path = String(requestUrl || '').split('?')[0].split('#')[0].trim();
    if (!path) {
      return false;
    }

    if (/\.(?:css|js|map|png|jpe?g|gif|svg|ico|woff2?|ttf|eot)$/i.test(path)) {
      return false;
    }

    const lastSegment = path.split('/').filter(Boolean).pop() || '';
    return lastSegment !== RouteConstants.SEGMENTS.STATUS.slice(1)
      && lastSegment !== RouteConstants.SEGMENTS.HEALTH.slice(1)
      && lastSegment !== RouteConstants.SEGMENTS.READY.slice(1);
  }

  /**
   * Requires an API-TOKEN identity specifically — a session cookie is not enough.
   *
   * The MCP surface is machine-to-machine and every call is scoped and audited against a token
   * record. Allowing a browser session through would hand a logged-in admin's tab the full tool
   * surface with no scopes attached, since scopes live on the token and a session has none.
   */
  requireApiToken() {
    return (req: any, res: any, next: any) => {
      if (!req.user) {
        return res.status(401).json({ error: 'Unauthorized: missing or invalid token' });
      }
      if (req.user.isApiKey !== true) {
        return res.status(403).json({ error: 'Forbidden: this endpoint requires an API token' });
      }
      next();
    };
  }

  guard(roles: string[] = []) {
    return (req: any, res: any, next: any) => {
      if (!req.user) {
        this.logger.warn(`Guard failed: No user on request for ${req.method} ${req.url}`);
        return res.status(401).json({ error: 'Unauthorized: missing or invalid token' });
      }

      if (roles.length > 0) {
        const hasRole = roles.some((role) => req.user.roles.includes(role));
        if (!hasRole) {
          return res.status(403).json({ error: 'Forbidden: insufficient permissions' });
        }
      }

      next();
    };
  }

  requirePermission(permission: string | string[]) {
    return async (req: any, res: any, next: any) => {
      if (!req.user) {
        this.logger.warn(`Permission guard failed: No user on request for ${req.method} ${req.url}`);
        return res.status(401).json({ error: 'Unauthorized: missing or invalid token' });
      }

      if (!this.permissionChecker()) {
        // Fail closed: without a configured permission checker we cannot evaluate
        // fine-grained permissions, so deny for everyone rather than silently
        // degrading to a coarse role check.
        this.logger.error(
          `Permission checker not configured — denying request requiring "${Array.isArray(permission) ? permission.join(', ') : permission}". ` +
          'Call setPermissionChecker() during auth bootstrap.'
        );
        return res.status(503).json({
          error: 'Service Unavailable: permission system not configured',
          required: permission
        });
      }

      const permissions = Array.isArray(permission) ? permission : [permission];
      const hasPermission = await this.holdsPermission(req, permissions);

      if (!hasPermission) {
        this.logger.warn(`Permission denied for user ${req.user.email}: requires ${permissions.join(' OR ')}`);
        return res.status(403).json({
          error: 'Forbidden: missing required permission',
          required: permissions
        });
      }

      next();
    };
  }

  /** The check behind {@link requirePermission}, for a route open to every member that answers a manager more. Fails closed. */
  async holdsPermission(req: any, permissions: string[]): Promise<boolean> {
    if (!req?.user || !this.permissionChecker()) return false;
    // Against the roles IN EFFECT for this request — which on a multi-tenant deployment are the
    // account's roles on the site it is acting in (narrowed by `applyTenantRoles` above), not the
    // account's global ones. Resolving globally here is what made a site administrator's `admin`
    // role decorative: `guard(['admin'])` let it through and every permission-gated screen behind
    // that guard refused it, because the account is a plain customer everywhere else.
    //
    // An EMPTY list is an answer, not a gap: a member whose membership carries no roles holds nothing
    // on that site. Falling back to the account's global roles whenever the list was empty handed such
    // a member whatever the account held anywhere — a global `admin`, measured on a site where the
    // membership said []. Only a user with no role list at all is looked up globally.
    const effectiveRoles: string[] | null = Array.isArray(req.user.roles) ? req.user.roles : null;
    const userId = parseInt(req.user.id);

    for (const perm of permissions) {
      const granted = effectiveRoles
        ? await this.permissionChecker()!.hasPermissionForRoles(effectiveRoles, perm)
        : await this.permissionChecker()!.hasPermission(userId, perm);
      if (granted) return true;
    }
    return false;
  }
}
