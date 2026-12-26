import http from 'http';
import { GatewayRetryPolicy } from '@cli/services/gateway-retry-policy';
import { RefusedAddressLookup } from '@cli/services/refused-address-lookup';
import { Duplex } from 'stream';
import httpProxy from 'http-proxy';
import { ApiPathUtils, GatewayTarget, InternalServiceAuth, RouteConstants } from '@fromcode119/core';
import { CertificateBundleClient } from '@cli/services/certificate-bundle-client';
import { GatewayPlainListenerPolicy } from '@cli/services/gateway-plain-listener-policy';
import { GatewayTlsListener } from '@cli/services/gateway-tls-listener';
import { GatewayHttp2Adapter } from '@cli/services/gateway/gateway-http2-adapter';
import { GatewayListener } from '@cli/services/gateway/gateway-listener';
import { GatewayUpstreamProbe } from '@cli/services/gateway/gateway-upstream-probe';
import { GatewayAbandonedResponse } from '@cli/services/gateway/gateway-abandoned-response';
import { RoutingMapClient } from '@cli/services/routing-map-client';
import { GatewayEdgeCheck } from '@cli/services/gateway/challenge/gateway-edge-check';
import { GatewayApiHostPath } from '@cli/services/gateway/gateway-api-host-path';
import { GatewayConsoleMount } from '@cli/services/gateway/gateway-console-mount';
import { GatewaySitePath } from '@cli/services/gateway/site-path/gateway-site-path';
import { GatewayHostRedirect } from '@cli/services/gateway/gateway-host-redirect';
import { GatewayRouteRules } from '@cli/services/gateway/gateway-route-rules';
import { GatewayAccessLog } from '@cli/services/gateway/gateway-access-log';
import { GatewayHealthAccess } from '@cli/services/gateway/gateway-health-access';
import { GatewayControlChannel } from '@cli/services/gateway/control/gateway-control-channel';
import { GatewayTunnel } from '@cli/services/gateway/control/gateway-tunnel';

/**
 * The platform's own edge (T6 §3.1): the ONE upstream the TLS terminator forwards every host to.
 *
 * Routes by HOST from the tenant table (via RoutingMapClient): a site's hosts → frontend, a
 * workspace's hosts → admin, any `api.` alias → api, the platform's own hosts as configured. NONE of
 * that is decided here — `TenantRouteMap.build` owns every one of those rules, including the `api.`
 * alias, and this class only looks up the answer.
 *
 * A host nobody owns is answered 404 here — fail-closed, the same rule the api applies, and it is the
 * gateway's 404: the request never reaches the api, though both use the same
 * `{"error":"unknown_host"}` body. When no routing map is configured (no internal secret) it routes by PATH within
 * one domain, so which component serves `/api` is NOT the same in both modes.
 *
 * The original Host header is kept and repeated as `X-Forwarded-Host`, which is what the apps'
 * tenancy reads first. WebSockets route the same way.
 */
export class PlatformGateway {
  static readonly RELOAD_PATH = RouteConstants.SEGMENTS.INTERNAL_ROUTING_RELOAD;
  static readonly HEALTH_PATH = RouteConstants.SEGMENTS.GATEWAY_HEALTH;
  /** The api's routing map, on the api's versioned base — the one place a version is composed here. */
  static readonly ROUTING_PATH = ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_ROUTING);
  /** The api's certificates, on the same versioned base. Only fetched when TLS termination is on. */
  static readonly CERTIFICATES_PATH = ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_CERTIFICATES);
  private static readonly DEFAULT_PORT = 3000;
  /** How long a stopping gateway lets requests in flight finish; under `RollingDeploy.STOP_GRACE_SECONDS`. */
  static readonly STOP_GRACE_MS = 25_000;

  /**
   * One pooled connection set to each app instead of a fresh socket per request, which made a burst from
   * ONE page load answer `Parse Error: Data after 'Connection: close'`.
   */
  private readonly addresses = new RefusedAddressLookup();
  private readonly agent = new http.Agent({ keepAlive: true, maxSockets: 256, maxFreeSockets: 32, lookup: this.addresses.lookup } as http.AgentOptions);

  private readonly proxy = httpProxy.createProxyServer({ ws: true, xfwd: true, agent: this.agent });
  private readonly retries = new GatewayRetryPolicy();
  private readonly abandoned = new GatewayAbandonedResponse();
  private readonly targetOf = new WeakMap<http.IncomingMessage, string>(); // where a retry goes
  private readonly mountOf = new WeakMap<http.IncomingMessage, string>(); // a console on a site path
  private readonly sitePath = new GatewaySitePath(); // a site shown under a path of another site
  // Health and the reload push are internal calls a watchdog makes every few seconds — not traffic.
  // Kept apart from `targetOf`: that one also arms the retry in the proxy error handler, which re-sends an HTTP
  // request and must never be handed an upgrade's socket.
  private readonly upgradeTargetOf = new WeakMap<http.IncomingMessage, string>();
  private readonly accessLog = new GatewayAccessLog((req) => this.targetOf.get(req) ?? this.upgradeTargetOf.get(req),
    (url) => url === PlatformGateway.HEALTH_PATH || url === PlatformGateway.RELOAD_PATH);
  private readonly port = PlatformGateway.readPort();
  private readonly targets: Record<string, string> = {
    [GatewayTarget.API.value]: process.env.API_TARGET_URL || 'http://api:3000',
    [GatewayTarget.ADMIN.value]: process.env.ADMIN_TARGET_URL || 'http://admin:3000',
    [GatewayTarget.FRONTEND.value]: String(process.env.FRONTEND_TARGET_URL || '').trim(),
  };
  private readonly upstreamProbe = new GatewayUpstreamProbe(this.targets[GatewayTarget.FRONTEND.value], this.agent);

  /** The listening server, so a caller (and the tests) can reach and close it. */
  server: http.Server | null = null;
  /** Accepts for `server`: reads the PROXY header from `edge`, and stops gracefully. */
  listener: GatewayListener | null = null;
  /**
   * TLS termination, when this deployment asked for it. Null is the default and means the gateway
   * behaves exactly as it always has: something in front of it holds the certificates.
   */
  private readonly tlsPort = GatewayTlsListener.readPort();
  private readonly certificates = new CertificateBundleClient(`${process.env.API_TARGET_URL || 'http://api:3000'}${PlatformGateway.CERTIFICATES_PATH}`);
  private readonly edge = new GatewayEdgeCheck(() => this.routing.resolveMap(), (req) => PlatformGateway.hostOf(req));
  private readonly tls: GatewayTlsListener | null = this.tlsPort === null ? null : new GatewayTlsListener(this.tlsPort, this.certificates, () => this.routing.current?.relays ?? []);
  private readonly plainPolicy = new GatewayPlainListenerPolicy(this.tlsPort !== null);
  private readonly healthAccess = new GatewayHealthAccess(() => this.routing.current?.relays ?? []);
  /** Settings → Security → Edges: the port edges reach the platform on; opened only when configured. */
  readonly control = new GatewayControlChannel(() => this.routing.current, (socket, edge) => new GatewayTunnel(() => this.listener, () => this.tls?.listener ?? null).accept(socket, edge));

  constructor(private readonly routing: RoutingMapClient = new RoutingMapClient(`${process.env.API_TARGET_URL || 'http://api:3000'}${PlatformGateway.ROUTING_PATH}`)) {}

  start(): void {
    this.proxy.on('error', (error, req, res) => {
      // The visitor left and the request to the app was let go on purpose: nobody to retry for or answer.
      if (res && 'writeHead' in res && GatewayAbandonedResponse.gone(res)) return;
      const target = this.targetOf.get(req);
      this.addresses.noteRefused(error as NodeJS.ErrnoException);
      if (target && this.retries.allows(error as NodeJS.ErrnoException, req, res)) {
        this.forward(req, res as http.ServerResponse, target);
        return;
      }
      console.error('[platform-gateway] proxy error:', error.message);
      if (!res || !('writeHead' in res) || typeof res.writeHead !== 'function') return;
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Service unavailable - is the target process running?');
        return;
      }
      // The response is already on the wire, so there is nothing to say — cut it, or the upstream keeps
      // writing into a finished response.
      res.destroy();
    });
    this.proxy.on('proxyRes', (proxyRes, req, res) => {
      const mount = this.mountOf.get(req);
      if (mount && proxyRes.headers.location) proxyRes.headers.location = GatewayConsoleMount.rewriteLocation(proxyRes.headers.location, mount, PlatformGateway.hostOf(req));
      GatewayHttp2Adapter.toHttp2(proxyRes, req);
      if (this.sitePath.owns(req)) void this.sitePath.answer(proxyRes, req, res as http.ServerResponse);
    });
    // What the upstream answered a WebSocket upgrade with, for the access log: 101, or the code it declined with.
    this.proxy.on('proxyReqWs', (proxyReq, req) => {
      proxyReq.once('upgrade', () => this.accessLog.upgradeAnswered(req, 101));
      proxyReq.once('response', (upstream) => this.accessLog.upgradeAnswered(req, upstream.statusCode || 0));
    });
    this.proxy.on('proxyReq', (proxyReq, req, res) => {
      const host = String(req.headers.host || '');
      if (host && !proxyReq.getHeader('x-forwarded-host')) proxyReq.setHeader('x-forwarded-host', host);
      this.abandoned.watch(proxyReq, res as http.ServerResponse);
    });

    const server = http.createServer((req, res) => {
      // A connection that goes away mid-response leaves the upstream still writing into a response that
      // has ended. With no listener, Node turns that into an UNHANDLED 'error' and the process exits —
      // so one aborted request took the whole edge down and every site answered 502 until it restarted.
      res.on('error', (error: Error) => console.warn('[platform-gateway] response error:', error.message));
      req.on('error', (error: Error) => console.warn('[platform-gateway] request error:', error.message));
      this.accessLog.track(req, res);
      this.handlePlain(req, res).catch(() => res.destroy());
    });
    server.on('clientError', (error: Error, socket) => {
      console.warn('[platform-gateway] client error:', error.message);
      socket.destroy();
    });
    server.on('upgrade', (req, socket, head) => { this.upgrade(req, socket, head); });
    this.server = server;
    this.listener = new GatewayListener(server, undefined, () => this.routing.current?.relays ?? []); // Trusted relays
    this.listener.listen(this.port, () => {
      void this.routing.refresh().then(() => { this.logStartup(); this.control.start(); this.routing.watch(); });
    });

    // Only when this deployment asked for it. The TLS listener serves the SAME handler, so a request
    // is routed identically however it arrived — the only difference is which socket it came in on.
    if (this.tls) {
      this.tls.start({
        request: (req, res) => { this.accessLog.track(req, res as http.ServerResponse); this.handle(req, res).catch(() => res.destroy()); },
        upgrade: (req, socket, head) => { this.upgrade(req, socket, head); },
      });
      void this.certificates.refresh();
    }
  }

  /** What the watchdog asks besides the health path: does a page request reach the frontend? */
  upstreamStalled(): Promise<string | null> {
    return this.upstreamProbe.stalled();
  }

  /** Stops gracefully: accepts nothing more, lets what is in flight finish (up to `graceMs`); `edge` sends new connections to the replacement. */
  async stop(graceMs: number): Promise<void> {
    await Promise.all([this.listener?.stop(graceMs), this.tls?.stop(graceMs), this.control.stop(), this.routing.unwatch()]);
    this.agent.destroy();
  }

  private upgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): void {
    this.accessLog.trackUpgrade(req, socket);
    this.targetFor(req).then(async (target) => {
      if (!target || !(await this.edge.allowsUpgrade(req))) { this.accessLog.upgradeRefused(req); socket.destroy(); return; }
      this.upgradeTargetOf.set(req, target);
      this.proxy.ws(req, socket, head, { target });
    }).catch(() => socket.destroy());
  }

  /**
   * A request that arrived over plain HTTP.
   *
   * Once this gateway holds the certificates, plain HTTP is only a signpost to HTTPS. Health and the
   * reload push stay reachable on it: both are internal calls on the container network, and sending
   * a monitoring check or the api's own push through a redirect would break them for no benefit.
   */
  private async handlePlain(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = req.url || '/';
    const internal = (url === PlatformGateway.HEALTH_PATH && this.healthAccess.allowed(req)) || url === PlatformGateway.RELOAD_PATH;
    const redirect = internal || !this.tls ? null : this.plainPolicy.redirectFor(req, await this.certificates.resolve());
    if (redirect) {
      res.writeHead(301, { Location: redirect, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Use HTTPS.');
      return;
    }
    return this.handle(req, res);
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = req.url || '/';
    if (url === PlatformGateway.HEALTH_PATH && this.healthAccess.allowed(req)) return this.health(req, res);
    if (url === PlatformGateway.RELOAD_PATH && req.method === 'POST') return this.reload(req, res);
    // A certificate authority proving a host is ours, before that host has a certificate or a route.
    // Answered for ANY hostname, even one the routing map has never heard of.
    if (GatewayPlainListenerPolicy.isChallengePath(url)) {
      const api = this.targets[GatewayTarget.API.value];
      if (api) { this.forward(req, res, api); return; }
    }
    if (await this.edge.handle(req, res)) return; // Settings → Security → Edge protection
    if (GatewayHostRedirect.answered(await this.routing.resolveMap(), PlatformGateway.hostOf(req), req, res)) return;
    const target = await this.targetFor(req);
    if (!target) {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'unknown_host', host: PlatformGateway.hostOf(req) }));
      return;
    }
    this.forward(req, res, target);
  }

  private forward(req: http.IncomingMessage, res: http.ServerResponse, target: string): void {
    this.targetOf.set(req, target);
    this.proxy.web(req, res, { target, selfHandleResponse: this.sitePath.owns(req) });
  }

  /**
   * The upstream for this request, or null for an unknown host. An api host's root path is put under
   * the api base; a site's console path is removed and named to the admin in a header.
   */
  async targetFor(req: http.IncomingMessage): Promise<string | null> {
    const map = await this.routing.resolveMap();
    this.sitePath.enter(map, PlatformGateway.hostOf(req), req);
    const host = PlatformGateway.hostOf(req);
    req.url = GatewayApiHostPath.upstream(map, host, req.url || '/');
    const mounted = GatewayConsoleMount.resolve(map, host, req.url);
    GatewayConsoleMount.applyHeader(req, mounted?.mount ?? null);
    if (!mounted) return GatewayRouteRules.resolveTarget(map, host, req.url, this.targets);
    this.mountOf.set(req, mounted.mount);
    req.url = mounted.url;
    return GatewayConsoleMount.targetFor(mounted, this.targets);
  }

  private async reload(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!InternalServiceAuth.authorize(req.headers[InternalServiceAuth.HEADER])) {
      res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'internal_secret_required' }));
      return;
    }
    // ONE reload refreshes routing AND certificates. There is deliberately no second endpoint: two
    // signals that can disagree about which half changed is harder to keep correct than one that
    // always refreshes both, and an upload changes what this process must serve just as a tenant
    // change does.
    const [map, bundle] = await Promise.all([
      this.routing.refresh(),
      this.tls ? this.certificates.refresh() : Promise.resolve(null),
    ]);
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, hosts: map?.size ?? 0, certificates: bundle?.size ?? 0 }));
  }

  private health(req: http.IncomingMessage, res: http.ServerResponse): void {
    const map = this.routing.current;
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    if (!this.healthAccess.detailed(req)) { res.end(JSON.stringify({ ok: true })); return; }
    res.end(JSON.stringify({
      ok: true,
      mode: this.routing.enabled ? 'host-routing' : 'single-domain',
      hosts: map?.size ?? 0,
      mapAgeMs: this.routing.ageMs,
      targets: this.targets,
      // The admin shows these verbatim rather than implying that storing a certificate served it.
      tls: this.tls !== null,
      certificates: this.tls?.size ?? 0,
      certificatesAgeMs: this.certificates.ageMs,
    }));
  }

  private logStartup(): void {
    const map = this.routing.current;
    console.log(`[platform-gateway] listening on http://0.0.0.0:${this.port} mode=${this.routing.enabled ? 'host-routing' : 'single-domain'} hosts=${map?.size ?? 0}`);
    for (const [name, target] of Object.entries(this.targets)) if (target) console.log(`[platform-gateway]   ${name} → ${target}`);
  }

  private static hostOf(req: http.IncomingMessage): string {
    return String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
  }

  private static readPort(): number {
    const parsed = Number.parseInt(String(process.env.PORT || PlatformGateway.DEFAULT_PORT), 10);
    // 0 is a real answer — "any free port" — and rejecting it sent a test gateway onto the live 3000.
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : PlatformGateway.DEFAULT_PORT;
  }
}
