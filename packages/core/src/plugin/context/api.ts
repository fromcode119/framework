import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { IMiddlewareConfig } from '@core/interfaces/middleware-config.interface';
import { Logger } from '@core/logging';
import { RequestContextUtils } from '@core/context/request-context';
import { PluginHealthRouteHandler } from '@core/plugin/plugin-health-route-handler';
import { RouteConstants } from '@core/constants/route.constants';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { IPluginHealthProbeResult } from '@core/plugin/interfaces/plugin-health-probe-result.interface';
import { ContextSecurityProxy } from '@core/plugin/context/utils';
import { RateLimiter } from '@core/security/rate-limiter';
import { ApiAccessGate } from '@core/plugin/context/api-access-gate';
import { AccessLevel } from '@core/plugin/context/enums/access-level.enum';
import { IApiAccessDescriptor } from '@core/plugin/context/interfaces/api-access-descriptor.interface';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
import { AsyncRouteGuard } from '@core/base/async-route-guard';
import { ApiResponseCache } from '@core/plugin/context/api-response-cache';
import { PluginPlatformRoute } from '@core/plugin/context/plugin-platform-route';
import { FeatureRouteGate } from '@core/features/feature-route-gate';
import { PluginOpenRoutes } from '@core/plugin/context/plugin-open-routes';

export class ApiContextProxy {
  private static readonly apiLimiter = new RateLimiter(1000, 60000);
  private static readonly reservedPaths = ['config', 'settings', 'toggle', 'logs', 'sandbox', 'active', 'marketplace', 'install', 'upload'];

  static createApiProxy(
  plugin: ILoadedPlugin,
  manager: IPluginManagerInterface,
  pluginLogger: Logger,
  security: ReturnType<typeof ContextSecurityProxy.createSecurityHelpers>
) {
      const { hasCapability, handleViolation, handleRateLimit } = security;

      const createApiWrapper = (method: string) => (path: string, ...handlers: any[]) => {
        if (!hasCapability('api')) {
          handleViolation('api');
        }

        // A route may DECLARE its access as a leading `{ access }` descriptor. The central fail-closed
        // gate (ApiAccessGate) enforces it when ENFORCE_AUTHZ_GATEWAY=true; undeclared => admin-only.
        // `use` (raw middleware) is exempt — it is not a terminal route.
        // Read per request, not here: a plugin host updates its routes' descriptors in place when a newer
        // process of the plugin declares them differently (PluginHostRegistrations).
        let descriptor: IApiAccessDescriptor | undefined;
        if (method !== 'use' && ApiAccessGate.isDescriptor(handlers[0])) {
          descriptor = handlers[0];
          handlers = handlers.slice(1);
        }

        if (!ApiContextProxy.apiLimiter.check(plugin.manifest.slug)) {
          handleRateLimit('API Registration');
        }

        if (path.includes('..')) {
          throw new Error(`Security Violation: Plugin "${plugin.manifest.slug}" attempted invalid API path: ${path}`);
        }

        const cleanPath = path.startsWith('/') ? path.slice(1) : path;
        const firstSegment = cleanPath.split('/')[0];

        if (ApiContextProxy.reservedPaths.includes(firstSegment)) {
          throw new Error(`Conflict: Plugin "${plugin.manifest.slug}" attempted to register a reserved system path: /${firstSegment}.`);
        }
        PluginPlatformRoute.assertRegistration(plugin.manifest.slug, plugin.manifest.platform === true, cleanPath, descriptor, method);

        FeatureRouteGate.assertDeclared(plugin, descriptor, cleanPath);

        const fullPath = `/${plugin.manifest.slug}/${cleanPath}`;
        PluginOpenRoutes.register(plugin.manifest.slug, fullPath, descriptor, method);

        if (!manager.apiHost) {
          pluginLogger.debug(`Registered ${method.toUpperCase()} ${fullPath} (MOCK)`);
          return;
        }

        // A plugin that hands over a whole express Router (`context.api.use('/', router.router)` — the
        // repo convention) cannot be protected by the try/catch below: the Router returns synchronously
        // and Express invokes its layers itself, so a rejection inside a layer is never observed and
        // kills the process. Wrap the layers themselves. Handlers already guarded by BaseRouter are
        // marked and skipped, so this never double-wraps.
        FeatureRouteGate.bindRouters(plugin, manager, handlers, cleanPath);
        handlers.forEach(handler => AsyncRouteGuard.wrapRouter(handler, plugin.manifest.slug));

        const wrappedHandlers = handlers.map(handler => async (req: any, res: any, next: any) => {
          try {
            const currentPlugin = manager.plugins.get(plugin.manifest.slug);
            if (!currentPlugin || currentPlugin.state !== PluginState.ACTIVE) {
              return res.status(403).json({
                error: `Plugin "${plugin.manifest.slug}" is disabled`,
                code: 'PLUGIN_DISABLED'
              });
            }
            // A PLATFORM route answers for no single tenant, so the tenant axis below does not apply;
            // it is refused instead whenever a tenant IS bound (PluginPlatformRoute).
            if (descriptor?.platform === true) {
              const refusal = PluginPlatformRoute.refusal(currentPlugin);
              if (refusal) return res.status(refusal.status).json({ error: refusal.error, code: refusal.code });
              return await handler(req, res, next);
            }
            // The middleware exempted this path from tenant resolution because it names the reserved
            // segment; only a declared platform route may answer it.
            if (PluginPlatformRoute.isPlatformRequest(req.originalUrl)) {
              // A catch-all `use()` mounted at the plugin's first boot comes BEFORE a platform route an
              // update adds (Express keeps the order routes were mounted in), so it steps aside: the newer
              // route answers, or nothing does. Answering 404 here hid every new platform route until the
              // api restarted.
              if (method === 'use') return next();
              return res.status(404).json({ error: 'Not found', code: 'NOT_A_PLATFORM_ROUTE' });
            }
            // The TENANT axis. Routes are registered once at boot for every installed plugin, and
            // this gate runs on every request — which is exactly why turning a plugin on or off for
            // a customer needs no restart. The reason is reported separately from the platform one
            // above: "your site does not run this" and "this plugin is broken" are different
            // answers, and telling an operator the wrong one costs an afternoon.
            // A BUNDLED extension is platform surface, not a per-site product: nobody enables the
            // framework's own build-sources screen for a site, so this gate refused every one of its
            // requests while the screen itself rendered — the page loaded and then said it was not
            // enabled here.
            if (!PluginTenantAccess.isVisibleForCurrentTenant(plugin)) {
              // Name the tenant. "Not enabled for this site" and "this request never got a site"
              // are different faults with different fixes, and a 403 that cannot tell them apart
              // sends an operator looking in the wrong place.
              const tenantId = RequestContextUtils.getTenantId();
              return res.status(403).json({
                error: tenantId
                  ? `Plugin "${plugin.manifest.slug}" is not enabled for this site`
                  : `Plugin "${plugin.manifest.slug}" is unavailable: this request resolved no site`,
                code: tenantId ? 'PLUGIN_NOT_ENABLED_FOR_TENANT' : 'NO_TENANT_IN_REQUEST',
                tenantId: tenantId ?? null,
              });
            }
            await handler(req, res, next);
          } catch (error) {
            next(error);
          }
        });

        const gate = method === 'use' ? null : ApiAccessGate.follow(() => descriptor?.access);
        // After the access gate, before the handler: a declared route's repeat anonymous GETs (ApiResponseCache).
        const cached = descriptor;
        const cache = method === 'get' && cached
          ? [ApiResponseCache.middleware(plugin, () => manager.plugins.get(plugin.manifest.slug), () => cached.anonymousCache === true)]
          : [];
        // Every declared route carries it: a newer process of the plugin may put a mounted route in a feature.
        const feature = cached ? [FeatureRouteGate.middleware(plugin.manifest.slug, manager, () => cached)] : [];
        manager.apiHost[method](fullPath, ...(gate ? [gate] : []), ...feature, ...cache, ...wrappedHandlers);
      };

      return {
        get: createApiWrapper('get'),
        health: (probe?: () => IPluginHealthProbeResult | Promise<IPluginHealthProbeResult>) => {
          createApiWrapper('get')(
            RouteConstants.SEGMENTS.HEALTH,
            { access: AccessLevel.PUBLIC },
            PluginHealthRouteHandler.createForPlugin(plugin.manifest, probe),
          );
        },
        post: createApiWrapper('post'),
        put: createApiWrapper('put'),
        delete: createApiWrapper('delete'),
        patch: createApiWrapper('patch'),
        status: (probe?: () => IPluginHealthProbeResult | Promise<IPluginHealthProbeResult>) => {
          createApiWrapper('get')(
            RouteConstants.SEGMENTS.STATUS,
            { access: AccessLevel.PUBLIC },
            PluginHealthRouteHandler.createForPlugin(plugin.manifest, probe),
          );
        },
        use: createApiWrapper('use'),
        registerMiddleware: (config: IMiddlewareConfig) => {
          if (!hasCapability('api')) {
            handleViolation('api');
          }

          const originalHandler = config.handler;
          config.handler = (req: any, res: any, next: any) => {
            const currentPlugin = manager.plugins.get(plugin.manifest.slug);
            if (!currentPlugin || currentPlugin.state !== PluginState.ACTIVE) {
              return next();
            }
            // Same two axes for global middleware: a plugin a tenant does not run must not observe,
            // rewrite or short-circuit that tenant's requests.
            if (!PluginTenantAccess.isEnabledForCurrentTenant(plugin.manifest.slug)) {
              return next();
            }
            return originalHandler(req, res, next);
          };

          config.pluginSlug = plugin.manifest.slug;
          manager.middlewares.register(config);
          pluginLogger.debug(`Registered global middleware: ${config.id} (${config.stage})`);
        }
      };

  }
}