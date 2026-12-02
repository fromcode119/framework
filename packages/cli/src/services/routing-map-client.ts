import { BootstrapSecretsService, InternalServiceAuth, TenantRouteMap } from '@fromcode119/core';

/**
 * Keeps the gateway's copy of the api's host → app map (T6 §3.1).
 *
 * Fetched at start, refreshed on a timer, and refetched on demand when the api pushes a reload after a
 * tenant change. The LAST GOOD map survives a failed refresh: an api restart must not take routing
 * down with it. No secret configured → no map at all, and the gateway routes by path only (the
 * single-domain mode it always had).
 */
export class RoutingMapClient {
  static readonly ENV_TTL = 'GATEWAY_ROUTING_TTL_MS';
  static readonly DEFAULT_TTL_MS = 30_000;
  private static readonly TIMEOUT_MS = 5000;
  /** How often the watcher looks; it fetches only when there is no map or the map is older than the TTL. */
  static readonly WATCH_MS = 5_000;

  private map: TenantRouteMap | null = null;
  private fetchedAt = 0;
  private inflight: Promise<TenantRouteMap | null> | null = null;
  private watcher: NodeJS.Timeout | null = null;

  constructor(
    private readonly routingUrl: string,
    private readonly ttlMs: number = RoutingMapClient.readTtl(),
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  get enabled(): boolean {
    if (!InternalServiceAuth.isConfigured()) {
      // The api GENERATES the shared secret on first boot, and this process may well have started
      // before that file existed — compose ordering waits for the container, not for what it writes.
      // Adopting once at startup therefore finds nothing on exactly the boot that matters, the
      // gateway never fetches a map, and a platform nobody has set up answers 404 at `/`. Observed
      // on a fresh stack: it took a gateway restart to come right. Re-adopting here costs a file
      // read on a path that is already doing network I/O, and stops as soon as it succeeds.
      BootstrapSecretsService.adopt();
    }
    return InternalServiceAuth.isConfigured() && this.routingUrl.length > 0;
  }

  get current(): TenantRouteMap | null {
    return this.map;
  }

  get ageMs(): number {
    return this.fetchedAt ? Date.now() - this.fetchedAt : -1;
  }

  /**
   * Keeps the map current WITHOUT waiting for a request. A gateway that starts before the api answers
   * holds no map, and every other part that reads it (the edge control channel opens only once the map
   * says it should) would wait for a visitor's request to fetch one — which an edge that sends nothing to
   * an unready gateway never provides. Seen on a release: the api came up a minute after the gateway and
   * the gateway stayed at 0 hosts, with its control port closed, until it was restarted by hand.
   */
  watch(intervalMs: number = RoutingMapClient.WATCH_MS): void {
    if (this.watcher) return;
    this.watcher = setInterval(() => { void this.keepFresh(); }, intervalMs);
    this.watcher.unref?.();
  }

  unwatch(): void {
    if (this.watcher) clearInterval(this.watcher);
    this.watcher = null;
  }

  private keepFresh(): Promise<TenantRouteMap | null> {
    if (this.map && Date.now() - this.fetchedAt < this.ttlMs) return Promise.resolve(this.map);
    return this.refresh();
  }

  /** The map, refreshing when stale; never throws — a failed refresh keeps the last good map. */
  async resolveMap(): Promise<TenantRouteMap | null> {
    if (!this.enabled) return null;
    if (this.map && Date.now() - this.fetchedAt < this.ttlMs) return this.map;
    return this.refresh();
  }

  async refresh(): Promise<TenantRouteMap | null> {
    if (!this.enabled) return null;
    if (this.inflight) return this.inflight;
    this.inflight = this.fetchMap().finally(() => { this.inflight = null; });
    return this.inflight;
  }

  private async fetchMap(): Promise<TenantRouteMap | null> {
    try {
      const response = await this.fetchImpl(this.routingUrl, { headers: InternalServiceAuth.requestHeaders(), signal: AbortSignal.timeout(RoutingMapClient.TIMEOUT_MS) });
      if (!response.ok) {
        console.warn(`[platform-gateway] routing map refused: HTTP ${response.status}; keeping the last map (${this.map?.size ?? 0} hosts)`);
        return this.map;
      }
      this.map = TenantRouteMap.fromJson(await response.json());
      this.fetchedAt = Date.now();
      return this.map;
    } catch (error: any) {
      console.warn(`[platform-gateway] routing map unreachable: ${error?.message || error}; keeping the last map (${this.map?.size ?? 0} hosts)`);
      return this.map;
    }
  }

  private static readTtl(): number {
    const parsed = Number.parseInt(String(process.env[RoutingMapClient.ENV_TTL] || ''), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : RoutingMapClient.DEFAULT_TTL_MS;
  }
}
