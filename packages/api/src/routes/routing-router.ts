import express from 'express';
import { ApplicationDomainSettingsUtils, ApplicationUrlUtils, EdgeControlEndpoint, ExtensionShortPaths, EdgeProtectionReader, EdgeStopStore, InternalServiceAuth, WorkspaceConsoleAddresses, NetworkAddressUtils, RouteConstants, SystemConstants, TenantRouteMap } from '@fromcode119/core';
import type { IShortPathClaimant, TenantRegistryService } from '@fromcode119/core';
import { SetupMode } from '@fromcode119/core';

/**
 * `GET /internal/routing` — the host → app map the platform gateway routes by (T6 §3.1).
 *
 * Built from the tenant table on every call (it is small, and the gateway caches it); the platform's
 * own hosts come from the deployment's public app URLs. Secret-only: the header `InternalServiceAuth`
 * names, the same one the operator restart endpoints use. No secret configured → the route does not
 * answer at all, so a deployment that never set one exposes nothing.
 */
export class RoutingRouter {
  readonly router = express.Router();

  constructor(
    private readonly tenants: TenantRegistryService,
    /** The platform settings cache: Settings → Security → Trusted relays travels with the map. */
    private readonly settingsCache: Map<string, string> = new Map(),
    /** Settings → Security → Edge protection, read per site; null on a server with no database yet. */
    private readonly protection: EdgeProtectionReader | null = null,
    /** Settings → Security → Stopped addresses: carried so a stop outlives a gateway restart. */
    private readonly stops: EdgeStopStore | null = null,
    /** The installed plugins, for the short root addresses their manifests claim. */
    private readonly plugins: () => Iterable<IShortPathClaimant> = () => [],
    /** The database the workspace sales are read from; null on a server with no database yet. */
    private readonly db: unknown = null,
  ) {
    this.router.get(RouteConstants.SEGMENTS.INTERNAL_ROUTING, (req, res) => { void this.map(req, res); });
  }

  private async map(req: express.Request, res: express.Response): Promise<void> {
    if (!InternalServiceAuth.isConfigured() || !InternalServiceAuth.authorize(req.headers[InternalServiceAuth.HEADER])) {
      res.status(401).json({ error: 'internal_secret_required' });
      return;
    }
    const tenants = await this.tenants.list();
    const built = TenantRouteMap.build(tenants, {
      admin: ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.ADMIN_APP),
      api: ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.API_APP),
      frontend: ApplicationUrlUtils.readAppBaseUrlFromEnvironment(ApplicationUrlUtils.FRONTEND_APP),
      aliases: ApplicationDomainSettingsUtils.parseDomainAliases(this.settingsCache.get(SystemConstants.META_KEY.DOMAIN_ALIASES)),
    }, SetupMode.isActive(), this.db ? await WorkspaceConsoleAddresses.of(this.db, tenants) : new Map()).withRelays(NetworkAddressUtils.parseList(this.settingsCache.get(SystemConstants.META_KEY.TRUSTED_RELAYS)));
    const protectedMap = this.protection ? built.withProtection(await this.protection.read(tenants.map((tenant) => tenant.id))) : built;
    const stopped = this.stops ? protectedMap.withStops(await this.stops.stops(), await this.stops.released()) : protectedMap;
    const keys = SystemConstants.META_KEY;
    const map = stopped.withControl(EdgeControlEndpoint.from(this.settingsCache.get(keys.EDGE_CONTROL_ADDRESS), this.settingsCache.get(keys.EDGE_CONTROL_PORT)))
      .withShortPaths(ExtensionShortPaths.fromPlugins(this.plugins()));
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ...map.toJSON(), generatedAt: new Date().toISOString() });
  }
}
