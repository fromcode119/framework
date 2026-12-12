/** ServerMiddlewareSetup — configures Express middlewares. Extracted from APIServer (ARC-007). */

import express from 'express';
import { ApiOutcomeCounter, ApiPathUtils, CookieConstants, ExtensionShortPaths, SoldWorkspaceShortAddress, Logger, MiddlewareStage, PluginManager, RequestContextUtils, RequestSurfaceUtils, TenantMode, TenantResolutionRefusal } from '@fromcode119/core';
import type { TenantRecord } from '@fromcode119/core';
import { DatabasePoolWatch } from '@api/server/database-pool-watch';
import { InFlightRequests } from '@api/server/in-flight-requests';
import { AuthManager } from '@fromcode119/auth';
import { ApiConfig } from '@api/config/api-config';
import { RequestCookieService } from '@api/services/request/request-cookie-service';
import { RequestLocaleService } from '@api/services/request/request-locale-service';
import { RequestTenantService } from '@api/services/request/request-tenant-service';
import { ScimRouteUtils } from '@api/utils/scim-route-utils';
import { InternalRouteUtils } from '@api/utils/internal-route-utils';
import { ApiKeyTenantResolver } from '@api/services/request/api-key-tenant-resolver';
import { PublicSystemRouteUtils } from '@api/utils/public-system-route-utils';
import { TenantExemptRouteUtils } from '@api/utils/tenant-exempt-route-utils';
import { JsonCompressionMiddleware } from '@api/middlewares/json-compression-middleware';
import { RequestLoggerMiddleware } from '@api/middlewares/request-logger-middleware';
import { SecurityHeadersMiddleware } from '@api/middlewares/security-headers-middleware';
import { PlatformRobotsHeaderMiddleware } from '@api/middlewares/platform-robots-header-middleware';
import { PluginRouteRobotsHeaderMiddleware } from '@api/middlewares/plugin-route-robots-header-middleware';
import { ConsoleLocaleMiddleware } from '@api/middlewares/console-locale-middleware';
import { SessionUserContextMiddleware } from '@api/middlewares/session-user-context-middleware';
import { ServerTenantMiddlewareParts } from '@api/server/server-tenant-middleware-parts';
import { TenantRequestBinder } from '@api/server/tenant-request-binder';
import { AdminSiteExpectationGuard } from '@api/server/admin-site-expectation-guard';
import { FrameworkBearerHeader } from '@api/server/framework-bearer-header';

export class ServerMiddlewareSetup {
  private readonly requestCookies = new RequestCookieService();
  private readonly requestLocale = new RequestLocaleService();
  private readonly jsonCompression = new JsonCompressionMiddleware();
  private readonly platformRobots = new PlatformRobotsHeaderMiddleware();
  /** The tenant collaborators, built lazily from the manager's runtime connection. */
  private tenantParts: ServerTenantMiddlewareParts | null = null;

  constructor(
    private readonly app: express.Application,
    private readonly auth: AuthManager,
    private readonly manager: PluginManager,
    private readonly getMaintenanceStatus: () => Promise<boolean>,
    private readonly logger: Logger,
    private readonly getDefaultLocale: () => string = () => '',
  ) {}

  setup() {
    // First, so every response carries them — including an error or a refusal sent by a later middleware.
    this.app.disable('x-powered-by');
    this.app.use(new SecurityHeadersMiddleware().middleware());
    // Every finished response counts toward the monitor's api error rate (see PlatformHealthChecks).
    this.app.use((req, res, next) => { res.on('finish', () => ApiOutcomeCounter.record(res.statusCode, req.method, req.originalUrl, ApiOutcomeCounter.isRefusal(res))); next(); });
    // The access log — one line per finished response, refusals included, so it is mounted this early.
    this.app.use(new RequestLoggerMiddleware().middleware());
    // Requests queued for a database connection look idle from elsewhere (DatabasePoolWatch); open requests name who.
    this.app.use(InFlightRequests.middleware());
    new DatabasePoolWatch().start();

    // Gzip for anonymous public JSON GETs (e.g. /system/frontend) — BREACH-scoped:
    // requests carrying auth credentials are never compressed. See the middleware class.
    this.app.use(this.jsonCompression.middleware());

    // Dynamic pre-auth plugin middlewares
    this.app.use((req, res, next) => this.manager.middlewares.dispatch(MiddlewareStage.PRE_AUTH, req, res, next));

    this.app.use((req: any, res, next) => {
      // Prefer the platform's configured `default_locale` system setting; the
      // service's own 'en' default is only the last resort when none is configured.
      const locale = this.requestLocale.resolveRequestLocale(req, this.getDefaultLocale() || 'en');
      req.locale = locale;
      // Whether the request named its own locale — a site-bound request that did not speaks its site's
      // language, which is only known once the tenant is (`TenantRequestBinder`).
      req.localeExplicit = Boolean(this.requestLocale.explicitRequestLocale(req));
      this.runWithTenant(req, res, locale, next);
    });

    // Straight after tenant resolution, so "is a tenant bound?" is answerable, and before anything can
    // send a body — a header set after the response has begun is silently dropped.
    this.app.use(this.platformRobots.middleware());
    this.app.use(ApiPathUtils.pluginPath(''), new PluginRouteRobotsHeaderMiddleware().middleware());

    this.app.use(this.auth.middleware());
    // Who is signed in, and which console language they read — see each middleware.
    this.app.use(new SessionUserContextMiddleware().middleware());
    this.app.use(new ConsoleLocaleMiddleware(this.manager).middleware());

    // IMMEDIATELY after auth, and before anything that can return content: the first point in the
    // chain where both halves of the question exist — which site, and who is asking.
    this.app.use(this.parts().visibilityGate().middleware());

    // Dynamic post-auth plugin middlewares
    this.app.use((req, res, next) => this.manager.middlewares.dispatch(MiddlewareStage.POST_AUTH, req, res, next));

    // Maintenance mode check
    this.app.use(async (req: any, res, next) => {
      if (req.method === 'OPTIONS') return next();
      const isMaintenance = await this.getMaintenanceStatus();
      if (!isMaintenance) return next();

      res.setHeader('X-Framework-Maintenance', 'on');
      res.setHeader('Access-Control-Expose-Headers', 'X-Framework-Maintenance');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');

      const isAdmin = req.user && req.user.roles && req.user.roles.includes('admin');
      const isPublicSystemRoute = PublicSystemRouteUtils.isMaintenanceBypassPath(String(req.path || ''));

      if (isAdmin) { this.logger.debug(`Maintenance: ADMIN BYPASS for ${req.path} (${req.user?.email})`); return next(); }
      if (isPublicSystemRoute) return next();

      this.logger.warn(`Maintenance: BLOCKED request to ${req.path} from ${req.user?.email || 'Guest'}`);
      // CORS headers (including Allow-Origin / Allow-Credentials) are set by the
      // upstream `cors(corsOptions)` middleware, which validates the origin against
      // the configured allowlist. Reflecting `req.headers.origin` here with
      // credentials would bypass that allowlist and turn maintenance responses into
      // a credential-leak vector.
      ApiOutcomeCounter.refused(res);
      res.status(503).json({ error: 'Service Unavailable', message: 'System is currently undergoing maintenance. Please try again later.' });
    });

    // Dynamic pre-routing plugin middlewares
    this.app.use((req, res, next) => this.manager.middlewares.dispatch(MiddlewareStage.PRE_ROUTING, req, res, next));

    this.app.use((req: any, res, next) => {
      const probeRoutes = ApiConfig.getInstance().probeRoutes;
      const hasToken = this.requestCookies.hasCookie(req, CookieConstants.AUTH_TOKEN) ||
        this.requestCookies.hasCookie(req, CookieConstants.CLIENT_AUTH_TOKEN) ||
        FrameworkBearerHeader.carriesFrameworkToken(req.headers.authorization);
      const isNoise =
        req.url.includes(probeRoutes.HEALTH) ||
        req.url.includes(probeRoutes.READY) ||
        req.url.includes(ApiConfig.getInstance().routes.system.HEALTH) ||
        req.url.includes(ApiConfig.getInstance().routes.system.STATUS);
      // The request itself is in the access log (RequestLoggerMiddleware); this only flags a dead token.
      if (!req.user && hasToken && !isNoise) this.logger.warn(`Token present but user not authenticated for ${req.url}. Possibly expired or invalid format.`);
      next();
    });
  }

  /**
   * Resolves the request's tenant from its Host header, publishes it on the async request context,
   * and binds the database connection to it for the whole request.
   *
   * Fail-closed by construction: an unknown host is REFUSED. There is no default tenant and no
   * "first tenant" fallback — serving one customer's data on an unrecognised domain is the single
   * failure this entire layer exists to prevent.
   */
  private runWithTenant(req: any, res: any, locale: string, next: any): void {
    // Not tenant traffic, and none of it can return a tenant's row: liveness/readiness probes, the
    // extension assets the operator installed once for the whole platform, the ACME challenge a
    // certificate authority asks for before a host is known, the platform's own robots.txt, and a
    // plugin's platform routes. Exempted by PATH ONLY, each with its proof in `TenantExemptRouteUtils`.
    if (TenantExemptRouteUtils.isProbeRoute(req) || TenantExemptRouteUtils.isPublicAssetRoute(req)
      || TenantExemptRouteUtils.isAcmeChallengeRoute(req)
      || TenantExemptRouteUtils.isPlatformRobotsRoute(req)
      || TenantExemptRouteUtils.isPlatformPluginRoute(req)) {
      RequestContextUtils.storage.run({ locale }, () => next());
      return;
    }

    // The platform gateway's own calls (the host → app routing map) are internal, authenticated by
    // the shared secret, and read the tenant table itself — no tenant applies. Without the secret the
    // path is an ordinary request and gets the ordinary answer (404 unknown_host).
    if (InternalRouteUtils.isAuthorizedInternal(req)) {
      RequestContextUtils.storage.run({ locale }, () => next());
      return;
    }

    // Single-tenant deployment: no tenants configured, so there is nothing to route by and nothing
    // to isolate. Behaves exactly as it did before tenancy existed. Every EXISTING installation is
    // in this state, which is why this is a required path and not an optimisation.
    if (!TenantMode.isEnabled()) {
      RequestContextUtils.storage.run({ locale }, () => next());
      return;
    }

    // SCIM is the same shape as an api key: an external IdP with no browser Origin, no session and no
    // site in the URL — its BEARER TOKEN names the site, and `ScimRouter`'s guard resolves it and binds
    // the request. Resolving by Host here instead refused every call with `unknown_host` before the
    // guard ever ran. Nothing is granted by this exemption: an unmatched token is still a 401, and the
    // router binds the tenant before any route sees the request.
    if (ScimRouteUtils.isScimPath(req)) {
      RequestContextUtils.storage.run({ locale }, () => next());
      return;
    }

    // A machine client with an API key has no browser Origin and the shared api host: its TOKEN names
    // the site (see ApiKeyTenantResolver). Checked before the admin/storefront split — an api-key
    // request with an admin client header is still an api-key request.
    if (ApiKeyTenantResolver.hasKey(req)) {
      this.parts().apiKeyGate().run(req, res, locale, next);
      return;
    }

    // The admin is one host serving many tenants, so its tenant comes from the signed session token,
    // not the Host header. The storefront is the opposite and keeps resolving by host.
    //
    // The preview exchange is the ONE route that must resolve by host despite LOOKING like admin
    // traffic: it is a top-level navigation FROM the console, so it carries the console's Referer and
    // `isAdminRequestContext` reads exactly that. Without this it routed to whatever site the
    // operator's session was inside, the token failed its tenant check against the wrong site, and
    // the operator was silently redirected to the holding page. Found on the first real click.
    if (RequestSurfaceUtils.isAdminRequestContext(req) && !PublicSystemRouteUtils.resolvesConsoleByHost(req)) {
      this.runAdminTenant(req, res, locale, next);
      return;
    }

    // The Host first; then the browser's own Origin / Referer host. See RequestTenantService for why.
    const candidates = RequestTenantService.hostCandidates(req);
    const host = candidates[0] ?? '';

    this.resolveFirst(candidates)
      .then(async (tenant) => {
        if (!tenant) {
          res.status(404).json({ error: 'unknown_host', host });
          return;
        }
        if (!tenant.isActive) {
          ApiOutcomeCounter.refused(res);
          res.status(503).json({ error: 'tenant_suspended', host });
          return;
        }
        // Visibility is NOT decided here — it needs to know WHO is asking, and nothing does until the
        // auth middleware has run, which is necessarily after this. See SiteVisibilityMiddleware.
        const sold = await this.soldWorkspaceShortAddress(req, tenant);
        await this.parts().binder().bind(req, res, locale, sold ?? tenant, next, TenantRequestBinder.STOREFRONT_SURFACE);
      })
      .catch((error: unknown) => {
        this.logger.error(`Tenant resolution failed for host "${host}"`, error);
        res.status(500).json({ error: 'tenant_resolution_failed' });
      });
  }

  /**
   * A short address of a workspace this site sold (`/r/<key>/<code>` on the seller's own domain, see
   * SoldWorkspaceShortAddress): the workspace the key names, with the key taken out of the path so the
   * extension sees its own `/r/<code>`. Null for every other request, which stays the host's site.
   */
  private async soldWorkspaceShortAddress(req: any, tenant: TenantRecord): Promise<TenantRecord | null> {
    if (tenant.isWorkspace) return null;
    const split = SoldWorkspaceShortAddress.split(String(req.url || ''), ApiPathUtils.pluginPath(''), ExtensionShortPaths.fromPlugins(this.manager.getPlugins()));
    if (!split) return null;
    const db = (this.manager as any).schemaDb ?? this.manager.db;
    const workspace = await SoldWorkspaceShortAddress.workspaceFor(db, tenant, split.key, await this.parts().resolver().listActive());
    if (!workspace) return null;
    req.url = split.url;
    req.originalUrl = split.url;
    return workspace;
  }

  /** The first candidate host that names a tenant, or null. Order is the trust order. */
  private async resolveFirst(candidates: string[]) {
    for (const candidate of candidates) {
      const tenant = await this.parts().resolver().resolveByHost(candidate);
      if (tenant) return tenant;
    }
    return null;
  }

  /**
   * Admin-surface tenancy. A failure here is never a 404: the client has to tell "you have not
   * picked a tenant yet" (prompt for one) apart from "your access was revoked" (re-authenticate),
   * and neither is "this domain does not exist".
   */
  private runAdminTenant(req: any, res: any, locale: string, next: any): void {
    this.parts().admin().resolve(req)
      .then(async ({ tenant, reason }) => {
        if (!tenant) {
          // Unauthenticated admin traffic still has to reach the auth middleware and the login
          // route, so it continues WITHOUT a tenant rather than being refused here. Every
          // tenant-scoped query remains fail-closed on its own.
          if (reason?.allowsUnauthenticatedSurface) {
            // A signed-in operator in the PLATFORM scope: a write from a page opened for a site is refused.
            const refusal = reason === TenantResolutionRefusal.NO_TENANT_SELECTED ? AdminSiteExpectationGuard.refusal(req, null) : null;
            if (refusal) {
              res.status(409).json(refusal);
              return;
            }
            RequestContextUtils.storage.run({ locale }, () => next());
            return;
          }
          // A tenancy verdict must never take away the routes that EXIST to fix a bad session. On a
          // workspace domain the host names the tenant and membership decides, so an account with a
          // valid session and no membership there was answered `tenant_access_revoked` for every
          // admin-client request — `/auth/login` included, leaving no way to sign in as someone who
          // does have access, and `/auth/host` too, so the console could not even name the workspace
          // that had refused it. These routes are guardless and read no tenant rows, so they continue
          // WITHOUT a tenant bound: every tenant-scoped query behind them stays fail-closed.
          if (reason?.isAccessRevoked
            && (TenantExemptRouteUtils.isPublicAuthRoute(req) || PublicSystemRouteUtils.isTenancyOptionalPath(String(req.path || '')))) {
            RequestContextUtils.storage.run({ locale }, () => next());
            return;
          }
          res.status(403).json({ error: reason?.value });
          return;
        }
        if (!tenant.isActive) {
          ApiOutcomeCounter.refused(res);
          res.status(503).json({ error: 'tenant_suspended' });
          return;
        }
        const refusal = AdminSiteExpectationGuard.refusal(req, tenant.id);
        if (refusal) {
          res.status(409).json(refusal);
          return;
        }

        await this.parts().binder().bind(req, res, locale, tenant, next, TenantRequestBinder.ADMIN_SURFACE);
      })
      .catch((error: unknown) => {
        this.logger.error('Admin tenant resolution failed', error);
        res.status(500).json({ error: 'tenant_resolution_failed' });
      });
  }

  /** The tenant collaborators — see ServerTenantMiddlewareParts for why they are one object. */
  private parts(): ServerTenantMiddlewareParts {
    return (this.tenantParts ??= new ServerTenantMiddlewareParts(this.manager.db, this.auth, this.logger));
  }
}
