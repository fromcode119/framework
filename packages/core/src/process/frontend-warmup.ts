import http from 'http';
import { ApiPathUtils } from '@core/api/api-path-utils';
import { RouteConstants } from '@core/constants/route.constants';
import { SystemConstants } from '@core/constants/system.constants';
import { InternalServiceAuth } from '@core/security/internal-service-auth';
import { InternalServiceSecret } from '@core/security/internal-service-secret';
import { TenantRouteMap } from '@core/tenant/tenant-route-map';

/**
 * Renders every site's home page once on a new frontend, before it takes a single visitor.
 *
 * A site's theme renders in its own process, started on the first request that needs it, and a site the native
 * renderer serves first has its program translated (about 4 s for a large one). Measured on consecutive deploys:
 * the first visitor to each site after a release waited that long or got a 500, and the platform monitor reported
 * the sites down. Rendering each site here moves the wait from the first visitor to the deploy.
 *
 * The sites the native renderer serves go first, the largest first (by the plugins each runs), one at a time: the
 * largest program needs the most memory, and the most is free before the others are resident. The rest follow.
 *
 * The api may still be starting when the frontend is (compose starts both together) and the shared secret is a
 * file the api writes on its first boot, so the secret is looked for in that file and the api is asked again
 * for a while before the pass gives up.
 *
 * Never fails the start: a site that does not answer in time is logged and left to warm on its first
 * request, as before, and the whole pass is bounded so a release can never hang on it.
 */
export class FrontendWarmup {
  /** Per site: a cold theme process on this server takes ~25 s; twice that is a site that is not coming. */
  static readonly SITE_TIMEOUT_MS = 60_000;
  /** The whole pass, well inside the 240 s a rolling deploy waits for the new frontend to answer. */
  static readonly TOTAL_BUDGET_MS = 150_000;
  private static readonly MAP_TIMEOUT_MS = 10_000;
  /** How long the api is waited for before the pass gives up reading the sites, and how often it is asked. */
  static readonly API_WAIT_MS = 60_000;
  private static readonly API_RETRY_MS = 2_000;

  /** The warm-up port is the public one plus this. Never published and never named by the gateway. */
  static readonly PORT_OFFSET = 100;

  /**
   * Where Next starts before it takes visitors: another port, but the SAME hostname as the public one.
   * Next answers a middleware rewrite to its own host itself only when the destination matches the
   * hostname it was started with; started as 127.0.0.1, the storefront's `/` → `/fc-document` rewrite was
   * instead proxied to itself with the visitor's https scheme — TLS to a plain port — and every storefront
   * answered 500 (production, 2026-10-01, 0.2.290).
   */
  static listen(port: number, hostname: string): { port: number; hostname: string } {
    return { port: port + FrontendWarmup.PORT_OFFSET, hostname };
  }

  constructor(
    private readonly apiBase: string,
    private readonly localPort: number,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly log: (line: string) => void = (line) => console.log(`[frontend-warmup] ${line}`),
  ) {}

  /** What was warmed: each site's host with the status it answered, or the reason it did not. */
  async run(now: () => number = Date.now): Promise<Array<{ host: string; result: string }>> {
    const deadline = now() + FrontendWarmup.TOTAL_BUDGET_MS;
    const hosts = await this.orderedSiteHosts(now, deadline);
    const results: Array<{ host: string; result: string }> = [];
    for (const host of hosts) {
      const left = deadline - now();
      if (left <= 0) {
        results.push({ host, result: 'skipped (warm-up time used up)' });
        continue;
      }
      const started = now();
      const result = await this.render(host, Math.min(left, FrontendWarmup.SITE_TIMEOUT_MS));
      results.push({ host, result });
      this.log(`${host}: ${result} in ${now() - started} ms`);
    }
    return results;
  }

  /** The hosts to warm: native sites by size, largest first, then the others in the map's order. */
  private async orderedSiteHosts(now: () => number, deadline: number): Promise<string[]> {
    if (!this.apiBase) {
      this.log('no api address; nothing to warm');
      return [];
    }
    const sites = await this.siteTargets(now, deadline);
    if (!sites.length) return [];
    const renderers = await this.siteRenderers();
    const native = sites.filter((site) => renderers[site.tenantId] === SystemConstants.SSR_RENDERER_NATIVE);
    const others = sites.filter((site) => renderers[site.tenantId] !== SystemConstants.SSR_RENDERER_NATIVE);
    const sized = await Promise.all(native.map(async (site) => ({ site, size: await this.pluginsOf(site.host) })));
    sized.sort((a, b) => b.size - a.size);
    return [...sized.map((entry) => entry.site.host), ...others.map((site) => site.host)];
  }

  /** The sites of the routing map. Asked again while the api is not answering, within the pass's own budget. */
  private async siteTargets(now: () => number, deadline: number): Promise<Array<{ tenantId: string; host: string }>> {
    const waitUntil = Math.min(deadline, now() + FrontendWarmup.API_WAIT_MS);
    for (;;) {
      try {
        // The api writes the shared secret on its first boot, so it may not be there yet.
        if (!InternalServiceSecret.resolve()) throw new Error('no internal secret yet');
        const response = await this.fetchImpl(`${this.apiBase}${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_ROUTING)}`, { headers: InternalServiceAuth.requestHeaders(), signal: AbortSignal.timeout(FrontendWarmup.MAP_TIMEOUT_MS) });
        if (!response.ok) throw new Error(`routing map answered ${response.status}`);
        return TenantRouteMap.fromJson(await response.json()).siteTargets();
      } catch (error: any) {
        if (now() >= waitUntil) {
          this.log(`could not read the sites to warm (${error?.message ?? error}); they warm on first request`);
          return [];
        }
        await new Promise((resolve) => setTimeout(resolve, FrontendWarmup.API_RETRY_MS));
      }
    }
  }

  /** Site id → renderer. Empty when the api cannot say, which leaves every site in the map's order. */
  private async siteRenderers(): Promise<Record<string, string>> {
    try {
      const response = await this.fetchImpl(`${this.apiBase}${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_SITE_RENDERERS)}`, { headers: InternalServiceAuth.requestHeaders(), signal: AbortSignal.timeout(FrontendWarmup.MAP_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`site renderers answered ${response.status}`);
      const body = await response.json() as { renderers?: Record<string, string> };
      return body.renderers && typeof body.renderers === 'object' ? body.renderers : {};
    } catch (error: any) {
      this.log(`could not read which sites render natively (${error?.message ?? error}); warming in the map's order`);
      return {};
    }
  }

  /** How many plugins the site runs, as its public config lists them: the size of its program, in order. 0 when unknown. */
  private async pluginsOf(host: string): Promise<number> {
    try {
      const response = await this.fetchImpl(`${this.apiBase}${ApiPathUtils.versioned(SystemConstants.API_PATH.SYSTEM.FRONTEND)}`, { headers: { 'x-forwarded-host': host }, signal: AbortSignal.timeout(FrontendWarmup.MAP_TIMEOUT_MS) });
      if (!response.ok) return 0;
      const config = await response.json() as { plugins?: unknown };
      return Array.isArray(config.plugins) ? config.plugins.length : 0;
    } catch {
      return 0;
    }
  }

  /** Over `http`, not `fetch`: fetch treats `Host` as a forbidden header, and the host is what picks the site. */
  private render(host: string, timeoutMs: number): Promise<string> {
    return new Promise((resolve) => {
      const request = http.get({
        host: '127.0.0.1',
        port: this.localPort,
        path: '/',
        // As the gateway sends it: the host, and nothing claiming https — Next's own internal rewrite takes
        // its scheme from the request, and an https rewrite to this plain port fails every render.
        headers: { host, 'x-forwarded-host': host },
        timeout: timeoutMs,
      }, (response) => {
        response.resume();
        response.on('end', () => resolve(String(response.statusCode ?? '')));
        response.on('error', (error) => resolve(`no answer (${error.message})`));
      });
      request.on('timeout', () => request.destroy(new Error('timed out')));
      request.on('error', (error) => resolve(`no answer (${error.message})`));
    });
  }
}
