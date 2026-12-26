import { GatewayTarget } from '@core/tenant/gateway-target';
import { EdgeProtection } from '@core/security/edge/edge-protection';
import { EdgeStop } from '@core/security/edge/edge-stop';
import { EdgeControlEndpoint } from '@core/security/edge/identity/edge-control-endpoint';
import { ExtensionShortPaths } from '@core/tenant/extension-short-paths';
import { TenantHostRole } from '@core/tenant/tenant-host-role';
import { TenantRoute } from '@core/tenant/tenant-route';
import { SitePublicAddress } from '@core/tenant/site-public-address';
import { TenantRecord } from '@core/tenant/tenant-record';

/**
 * Host → app, derived from the tenant table and nothing else (T6 §3.1).
 * - a site's hosts → frontend; a workspace's hosts → admin;
 * - any `api.` alias → api, whatever the kind (device and app traffic);
 * - the platform's own hosts (admin, api, frontend) are passed in by the deployment.
 * Suspended tenants are still routed: the app answers 503 with the reason, which a 404 at the edge
 * would hide. An unknown host is simply absent — the gateway answers 404, fail-closed.
 */
export class TenantRouteMap {
  private readonly byHost = new Map<string, TenantRoute>();
  /** Sites shown under a path of another site's host: that host -> each address and the site's own host. */
  private readonly shownUnder = new Map<string, Array<{ address: SitePublicAddress; siteHost: string }>>();
  /**
   * This deployment has never been set up, so the gateway must let SOMEBODY in to do it.
   *
   * Carried on the map because the map is what the gateway already fetches and caches; a second
   * endpoint would be a second thing to keep in step. Decided at boot by `SetupMode` — never here.
   */
  readonly setup: boolean;
  /**
   * The relays in front of the platform whose PROXY header the gateway believes (Settings → Security →
   * Trusted relays). Carried here for the same reason as `setup`: the map is what the gateway fetches.
   */
  readonly relays: readonly string[];
  /** What the gateway enforces in front of each site (Settings → Security → Edge protection). */
  readonly protection: EdgeProtection;
  /**
   * The addresses stopped as scanners and not released (Settings → Security → Stopped addresses). The
   * gateway refuses each until its end; one an operator released is simply absent.
   */
  readonly stops: readonly EdgeStop[];
  /** Stops an operator released early: each entry's `until` is WHEN it was released. */
  readonly released: readonly EdgeStop[];
  /** Where edges reach the control channel (Settings → Security → Edges); null: the gateway opens none. */
  readonly control: EdgeControlEndpoint | null;
  /** Short root addresses extensions claim (`r` → its slug): see `ExtensionShortPaths`. */
  readonly shortPaths: Readonly<Record<string, string>>;

  constructor(routes: Iterable<TenantRoute>, setup = false, relays: readonly string[] = [], protection: EdgeProtection = EdgeProtection.NONE, stops: readonly EdgeStop[] = [], released: readonly EdgeStop[] = [], control: EdgeControlEndpoint | null = null, shortPaths: Readonly<Record<string, string>> = {}) {
    for (const route of routes) {
      this.byHost.set(route.host, route);
      const address = SitePublicAddress.read(route.publicAddress);
      const here = address ? this.shownUnder.get(address.host) ?? [] : [];
      // The site's first storefront host stands for it; its other hosts lead to the same address.
      if (address && !here.some((entry) => entry.address.path === address.path)) this.shownUnder.set(address.host, [...here, { address, siteHost: route.host }]);
    }
    this.setup = setup === true;
    this.relays = [...relays];
    this.protection = protection;
    this.stops = [...stops];
    this.released = [...released];
    this.control = control;
    this.shortPaths = { ...shortPaths };
  }

  /** This map, with the relays the operator declared. */
  withRelays(relays: readonly string[]): TenantRouteMap {
    return new TenantRouteMap(this.byHost.values(), this.setup, relays, this.protection, this.stops, this.released, this.control, this.shortPaths);
  }

  /** This map, with the edge protection the operator set. */
  withProtection(protection: EdgeProtection): TenantRouteMap {
    return new TenantRouteMap(this.byHost.values(), this.setup, this.relays, protection, this.stops, this.released, this.control, this.shortPaths);
  }

  /** This map, with the addresses currently stopped and the stops released early. */
  withStops(stops: readonly EdgeStop[], released: readonly EdgeStop[] = []): TenantRouteMap {
    return new TenantRouteMap(this.byHost.values(), this.setup, this.relays, this.protection, stops, released, this.control, this.shortPaths);
  }

  /** This map, with where edges reach the control channel. */
  withControl(control: EdgeControlEndpoint | null): TenantRouteMap {
    return new TenantRouteMap(this.byHost.values(), this.setup, this.relays, this.protection, this.stops, this.released, control, this.shortPaths);
  }

  /** This map, with the short addresses extensions claim. */
  withShortPaths(shortPaths: Readonly<Record<string, string>>): TenantRouteMap {
    return new TenantRouteMap(this.byHost.values(), this.setup, this.relays, this.protection, this.stops, this.released, this.control, shortPaths);
  }

  /** `consoles`: workspace id -> the customers' console it is opened on instead (`WorkspaceConsoleAddresses`). */
  static build(tenants: readonly TenantRecord[], platform: { admin?: string; api?: string; frontend?: string; aliases?: readonly string[] }, setup = false, consoles: ReadonlyMap<string, string> = new Map()): TenantRouteMap {
    const routes: TenantRoute[] = [];
    const platformHost = (value: string | undefined, target: GatewayTarget, consolePath = '') => {
      const host = TenantRouteMap.hostOf(value);
      if (host) routes.push(new TenantRoute(host, target, null, consolePath));
    };
    // The console on a PATH of the frontend's own host (`shop.com` + `shop.com/admin`). A host belongs
    // to one app, so a second route for the same host would replace the first and the console would
    // vanish behind the storefront. The frontend route carries the console path instead — the same
    // mount a site's "Console path" uses.
    const adminHost = TenantRouteMap.hostOf(platform.admin);
    const consolePath = adminHost && adminHost === TenantRouteMap.hostOf(platform.frontend) ? TenantRouteMap.pathOf(platform.admin) : '';
    // Settings → General → Domain aliases of a SINGLE-site install: more names for its storefront
    // (`www.shop.com`, the old `shop.example.com`). They were trusted for CORS and nothing else, so the
    // gateway had no route for them and the edge refused them a certificate. With sites, each site
    // declares its own aliases and those win. Added first, so a platform host always wins over one.
    if (!tenants.length && TenantRouteMap.hostOf(platform.frontend)) {
      for (const alias of platform.aliases || []) platformHost(`https://${alias}`, GatewayTarget.FRONTEND, consolePath);
    }
    if (!consolePath) platformHost(platform.admin, GatewayTarget.ADMIN);
    platformHost(platform.api, GatewayTarget.API);
    platformHost(platform.frontend, GatewayTarget.FRONTEND, consolePath);
    for (const tenant of tenants) {
      for (const host of tenant.hosts()) {
        // The DECLARED role, never the hostname. A host used to become the api by starting with
        // `api.`, so a shop alias called `api.shop.com` silently stopped serving the shop with
        // nothing on any screen saying so. `roleFor` answers from what the operator set, falling
        // back to the tenant's own kind.
        const role = tenant.roleFor(host);
        // A workspace whose seller has one console for all its customers has no address of its own: its
        // console is opened there, so this host answers nothing — except the short addresses (`/r/<code>`)
        // it sent out in messages before its links moved to the seller's domain. Those are already in
        // people's inboxes and cannot be changed, so they keep working.
        if (tenant.isWorkspace && consoles.has(tenant.id)) {
          routes.push(new TenantRoute(host, GatewayTarget.API, tenant.id, '', '', '', true));
          continue;
        }
        if (role === TenantHostRole.REDIRECT) {
          routes.push(new TenantRoute(host, GatewayTarget.FRONTEND, tenant.id, '', TenantRouteMap.hostOf(tenant.primaryHost)));
          continue;
        }
        const target = TenantRouteMap.targetFor(role);
        // A storefront host may also carry the tenant's console on a path the operator chose. A site
        // that took over the PLATFORM's storefront host (a single-site deployment that became its own
        // first site) keeps the platform console on the path it had: that route replaces the platform's
        // own route for the host, and without this the console vanished behind the storefront — the
        // console that lists the other sites. It opens as the platform console, with the site switcher,
        // because the site itself names no console path (`WorkspaceHostService` pins only those).
        const platformConsole = host === adminHost ? consolePath : '';
        const siteConsolePath = target === GatewayTarget.FRONTEND ? (tenant.consolePath || platformConsole) : '';
        // An api host may answer one extension at its root, where the operator bound one.
        const rootPlugin = target === GatewayTarget.API ? tenant.rootPluginFor(host) : '';
        routes.push(new TenantRoute(host, target, tenant.id, siteConsolePath, '', rootPlugin, false, target === GatewayTarget.FRONTEND && TenantRouteMap.mayShow(tenant, tenants) ? String(tenant.publicAddress) : ''));
      }
    }
    return new TenantRouteMap(routes, setup);
  }

  /** A site is shown under a host only while that host is a storefront of its own circle: whoever takes the domain over takes the path back. */
  private static mayShow(tenant: TenantRecord, tenants: readonly TenantRecord[]): boolean {
    const host = tenant.publicAddress?.host;
    return Boolean(host && tenant.circleId) && tenants.some((other) => other.id !== tenant.id && other.circleId === tenant.circleId && other.storefrontHosts().includes(host!));
  }

  /** One declared role, as the upstream the gateway proxies to. */
  private static targetFor(role: TenantHostRole): GatewayTarget {
    if (role === TenantHostRole.API) return GatewayTarget.API;
    if (role === TenantHostRole.ADMIN || role === TenantHostRole.CUSTOMER_CONSOLE) return GatewayTarget.ADMIN;
    return GatewayTarget.FRONTEND;
  }

  static fromJson(raw: unknown): TenantRouteMap {
    const list = Array.isArray((raw as any)?.routes) ? (raw as any).routes : [];
    return new TenantRouteMap(
      list.map((entry: unknown) => TenantRoute.from(entry)).filter((route: TenantRoute | null): route is TenantRoute => route !== null),
      (raw as any)?.setup === true,
      Array.isArray((raw as any)?.relays) ? (raw as any).relays.map((entry: unknown) => String(entry)) : [],
      EdgeProtection.fromJson((raw as any)?.protection),
      EdgeStop.listFromJson((raw as any)?.stops),
      EdgeStop.listFromJson((raw as any)?.released),
      EdgeControlEndpoint.fromJson((raw as any)?.control),
      ExtensionShortPaths.fromJson((raw as any)?.shortPaths),
    );
  }

  resolve(host: string): TenantRoute | undefined {
    return this.byHost.get(String(host ?? '').trim().toLowerCase().replace(/:\d+$/, ''));
  }

  /** The site shown at this path of this host, or null when the path is the host's own. */
  siteAt(host: string, url: string): { address: SitePublicAddress; siteHost: string } | null {
    const name = String(host ?? '').trim().toLowerCase().replace(/:\d+$/, '');
    const found = this.shownUnder.get(name)?.find((entry) => entry.address.inner(url) !== null);
    // The console of the host itself always wins over a site shown under the same path.
    return found && !found.address.covers(this.byHost.get(name)?.consolePath) ? found : null;
  }

  /** Whether any site is shown under a path of this host. */
  hasSitesUnder(host: string): boolean {
    return this.shownUnder.has(String(host ?? '').trim().toLowerCase().replace(/:\d+$/, ''));
  }

  get size(): number {
    return this.byHost.size;
  }

  /** Every site the map routes to, and null for the platform's own hosts when any are routed. */
  routedTenants(): Array<string | null> {
    return [...new Set([...this.byHost.values()].map((route) => route.tenantId ?? null))];
  }

  /** One host for each site the frontend serves — what a new frontend renders once before it takes visitors. */
  siteHosts(): string[] {
    return this.siteTargets().map((site) => site.host);
  }

  /** Each site's id with the host its storefront answers at (the same host {@link siteHosts} names for it). */
  siteTargets(): Array<{ tenantId: string; host: string }> {
    const bySite = new Map<string, string>();
    for (const route of this.byHost.values()) {
      if (route.tenantId && route.target === GatewayTarget.FRONTEND && !route.redirectHost && !bySite.has(route.tenantId)) bySite.set(route.tenantId, route.host);
    }
    return [...bySite].map(([tenantId, host]) => ({ tenantId, host }));
  }

  toJSON(): Record<string, unknown> {
    return { routes: [...this.byHost.values()].map((route) => route.toJSON()), setup: this.setup, relays: [...this.relays], protection: this.protection.toJSON(), stops: this.stops.map((stop) => stop.toJSON()), released: this.released.map((stop) => stop.toJSON()), control: this.control?.toJSON() ?? null, shortPaths: { ...this.shortPaths } };
  }

  /** A public app URL or bare host → bare host. */
  /** The URL's path without a trailing slash (`/admin`), or `''` for the root. */
  private static pathOf(value: string | undefined): string {
    const raw = String(value ?? '').trim();
    if (!raw) return '';
    try { return new URL(raw.includes('://') ? raw : `http://${raw}`).pathname.replace(/\/+$/, ''); } catch { return ''; }
  }

  private static hostOf(value: string | undefined): string {
    const raw = String(value ?? '').trim().toLowerCase();
    if (!raw) return '';
    try { return new URL(raw.includes('://') ? raw : `http://${raw}`).host.replace(/:\d+$/, ''); } catch { return ''; }
  }
}
