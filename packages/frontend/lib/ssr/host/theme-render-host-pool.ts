import { ThemeRenderIdentities, ThemeRenderSettings, ThemeSsrGeneration, IThemeRenderRequest } from '@fromcode119/document-plan';
import { ThemeRenderHost } from '@/lib/ssr/host/theme-render-host';
import { ThemeRenderProbe } from '@/lib/ssr/host/theme-render-probe';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import { IThemeRenderBoot } from '@/lib/ssr/host/interfaces/theme-render-boot.interface';

/**
 * The resident render hosts, one per generation signature, least-recently-used above the cap.
 *
 * The cap (`ssr_generation_cap`) used to bound registries in one process; it now bounds PROCESSES,
 * which is the stronger reason for it to exist. Sites on the same theme and plugin set share one
 * host, so residency is bounded by distinct signatures, not by tenants. A host that died is replaced
 * on the next request for its signature; a request for a signature this pool has never built waits
 * for that build and nothing else — builds of different generations no longer serialize, because
 * each has its own process and its own staging state.
 */
export class ThemeRenderHostPool {
  private static hosts = new Map<string, Promise<ThemeRenderHost | null>>();

  /** Signatures in least-recently-used order (front = oldest). */
  private static recency: string[] = [];

  /**
   * The signature each site renders with now. An extension update gives a site a new signature; the
   * world it leaves behind used to stay resident until the cap pushed it out, so a few updates filled
   * the storefront with superseded processes — five generations of one site at once, at the memory limit.
   */
  private static siteSignatures = new Map<string, string>();

  /** The order signatures were first built in: a site only moves FORWARD, to a newer world. */
  private static births = new Map<string, number>();
  private static born = 0;

  /**
   * The tail of each site's boot chain. A site boots ONE world at a time: a plugin release gives the
   * site a new signature, and releases arrive in bursts (six in fifteen minutes on a single site). Each
   * request carrying a newer config used to start its own process while the previous boot was still
   * loading, so the old world, every half-built one and the main process were resident together and the
   * container hit its memory limit. The world being replaced keeps serving until the next one is ready.
   */
  private static builds = new Map<string, Promise<unknown>>();

  /** How long a fallback-only world may go unused before it is retired. */
  static readonly IDLE_RETIRE_MS = 10 * 60_000;

  /** The clock of each site whose world is only a fallback, restarted by every page that world renders. */
  private static idle = new Map<string, ReturnType<typeof setTimeout>>();

  /** The newest signature each site has asked for: a queued boot for an older one is skipped, not run. */
  private static wanted = new Map<string, string>();
  /** The worlds being started, by signature. */
  private static readonly starting = new Map<string, ThemeRenderHost>();

  /** The site key of an install that carries no site id (a single-site deployment). */
  private static readonly STANDALONE_SITE = '\u0000standalone';

  static async render(args: {
    generation: ThemeSsrGeneration;
    settings: ThemeRenderSettings;
    frontendDir: string;
    boot: IThemeRenderBoot;
    request: IThemeRenderRequest;
    /** The site this page belongs to — what ties a new generation to the one it supersedes. */
    siteId: string;
    /** This world is only the fallback of a native site: it is retired once no page has needed it for a while. */
    retireWhenIdle?: boolean;
  }): Promise<ThemeSsrMarkup | null> {
    const { generation, settings, frontendDir, boot, request } = args;
    // A single-site install carries no site id. It is still ONE site: without a key here its replaced
    // worlds were never retired, and each update left a process resident until the cap pushed it out.
    const siteId = args.siteId || ThemeRenderHostPool.STANDALONE_SITE;
    const key = generation.signature;
    // A request still carrying the config from before an update must not bring the world it replaced
    // back to life; that one page renders client-side, as any server-render miss does.
    if (ThemeRenderHostPool.superseded(siteId, key)) return null;
    ThemeRenderHostPool.touch(key);
    let pending = ThemeRenderHostPool.hosts.get(key);
    let host = pending ? await pending : null;
    if (host && !host.isAlive) {
      ThemeRenderHostPool.hosts.delete(key);
      pending = undefined;
    }
    if (!pending) {
      if (!ThemeRenderHostPool.births.has(key)) ThemeRenderHostPool.births.set(key, ++ThemeRenderHostPool.born);
      // A world older than one this site already asked for is never booted: it would be replaced at once.
      const newest = ThemeRenderHostPool.wanted.get(siteId);
      if (newest && newest !== key && (ThemeRenderHostPool.births.get(newest) ?? 0) > (ThemeRenderHostPool.births.get(key) ?? 0)) return null;
      ThemeRenderHostPool.wanted.set(siteId, key);
      if (newest && newest !== key) ThemeRenderHostPool.abandon(newest);
      pending = ThemeRenderHostPool.enqueue(siteId, key, () => ThemeRenderHostPool.start(generation, settings, frontendDir, boot));
      ThemeRenderHostPool.hosts.set(key, pending);
      host = await pending;
      // Retire the world this site leaves BEFORE trimming to the cap: trimming first counted the
      // superseded world as resident and evicted another site's live one in its place.
      if (host) ThemeRenderHostPool.moveSite(siteId, key);
      ThemeRenderHostPool.evictAbove(settings.generationCap, key);
    }
    if (!host) return null;
    ThemeRenderHostPool.moveSite(siteId, key);
    // The cap is an operator setting and may be lowered while worlds are resident: trim to it now, not
    // only when the next world happens to be built. AFTER moveSite, which retires the world this site
    // left — trimming first would count that one as resident and evict another site's live world.
    ThemeRenderHostPool.evictAbove(settings.generationCap, key);
    ThemeRenderHostPool.watchIdle(siteId, key, args.retireWhenIdle === true);
    const parts = await host.render(request);
    ThemeRenderHostPool.watchIdle(siteId, key, args.retireWhenIdle === true);
    return parts ? ThemeSsrMarkup.fromParts(parts) : null;
  }

  /**
   * A world a native site only falls back to must not stay resident for ever: every page that needs it restarts
   * the clock, and a site whose pages are all served natively lets it run out. A site rendered by this world
   * alone has no clock.
   */
  private static watchIdle(siteId: string, signature: string, fallbackOnly: boolean): void {
    ThemeRenderHostPool.stopWatching(siteId);
    if (!fallbackOnly) return;
    const timer = setTimeout(() => {
      ThemeRenderHostPool.idle.delete(siteId);
      void ThemeRenderHostPool.retireSite(siteId, signature, `site ${siteId} has not needed it for ${ThemeRenderHostPool.IDLE_RETIRE_MS / 60_000} minutes`);
    }, ThemeRenderHostPool.IDLE_RETIRE_MS);
    timer.unref();
    ThemeRenderHostPool.idle.set(siteId, timer);
  }

  private static stopWatching(siteId: string): void {
    const timer = ThemeRenderHostPool.idle.get(siteId);
    if (timer) clearTimeout(timer);
    ThemeRenderHostPool.idle.delete(siteId);
  }

  /** Runs `boot` after the site's previous boot, unless a newer world was requested meanwhile. */
  private static enqueue(siteId: string, key: string, boot: () => Promise<ThemeRenderHost | null>): Promise<ThemeRenderHost | null> {
    const previous = ThemeRenderHostPool.builds.get(siteId) ?? Promise.resolve();
    const run = previous.then(async () => {
      if (ThemeRenderHostPool.wanted.get(siteId) !== key) {
        ThemeRenderHostPool.hosts.delete(key);
        console.info(`[frontend] SSR render host not booted, a newer world was requested for site ${siteId}: ${key}`);
        return null;
      }
      return boot();
    });
    ThemeRenderHostPool.builds.set(siteId, run.catch(() => null));
    return run;
  }

  /** The site is drawn by the generation `signature` now, whoever draws it: an older world still being started is not waited for. */
  static moveOn(siteId: string, signature: string): void {
    const site = siteId || ThemeRenderHostPool.STANDALONE_SITE;
    const before = ThemeRenderHostPool.wanted.get(site);
    if (!before || before === signature || !ThemeRenderHostPool.starting.has(before)) return;
    ThemeRenderHostPool.wanted.delete(site);
    ThemeRenderHostPool.abandon(before);
  }

  /** Stops the start of a world no site asks for any more: one that hangs would hold the newer one behind it. */
  private static abandon(signature: string): void {
    const host = ThemeRenderHostPool.starting.get(signature);
    if (!host || [...ThemeRenderHostPool.wanted.values()].includes(signature)) return;
    ThemeRenderProbe.abandon(host.generation.token);
    host.stop();
  }

  private static async start(generation: ThemeSsrGeneration, settings: ThemeRenderSettings, frontendDir: string, boot: IThemeRenderBoot): Promise<ThemeRenderHost | null> {
    const host = new ThemeRenderHost(generation, settings, frontendDir);
    ThemeRenderHostPool.starting.set(generation.signature, host);
    try {
      const provisions = await ThemeRenderProbe.provisionsFor(generation, settings, frontendDir, boot);
      if (await host.start({ ...boot, provisions })) return host;
    } catch (error) {
      console.warn(`[frontend] render host for ${generation.signature} could not start: ${error instanceof Error ? error.message : String(error)}`);
      host.stop();
    } finally {
      ThemeRenderHostPool.starting.delete(generation.signature);
    }
    // Forget the failed build so the next request for this signature retries rather than caching null.
    ThemeRenderHostPool.hosts.delete(generation.signature);
    ThemeRenderIdentities.release(generation.signature);
    return null;
  }

  /** Whether the site already moved on from this signature to one built after it. */
  private static superseded(siteId: string, signature: string): boolean {
    const current = siteId ? ThemeRenderHostPool.siteSignatures.get(siteId) : undefined;
    const born = ThemeRenderHostPool.births.get(signature);
    // A signature never built before is newer than anything the site renders with now.
    if (!current || current === signature || born === undefined) return false;
    return born < (ThemeRenderHostPool.births.get(current) ?? 0);
  }

  /** Records the site's current signature; the one it left is retired once no site renders with it. */
  private static moveSite(siteId: string, signature: string): void {
    if (!siteId) return;
    const previous = ThemeRenderHostPool.siteSignatures.get(siteId);
    ThemeRenderHostPool.siteSignatures.set(siteId, signature);
    if (!previous || previous === signature) return;
    if ([...ThemeRenderHostPool.siteSignatures.values()].includes(previous)) return;
    ThemeRenderHostPool.recency = ThemeRenderHostPool.recency.filter((entry) => entry !== previous);
    const pending = ThemeRenderHostPool.hosts.get(previous);
    ThemeRenderHostPool.hosts.delete(previous);
    void pending?.then((host) => host?.retire());
    ThemeRenderIdentities.release(previous);
    console.info(`[frontend] SSR render host superseded for site ${siteId}: ${previous}`);
  }

  /**
   * The site is served by another renderer now (the native one). Its Node world was only the fallback for the
   * pages it served while that renderer was not ready, so it is retired once no other site renders with it.
   */
  static leave(siteId: string, signature: string): void {
    void ThemeRenderHostPool.retireSite(siteId, signature, `site ${siteId || ThemeRenderHostPool.STANDALONE_SITE} is served by the native renderer`);
  }

  /**
   * Retires the site's host for `signature` unless another site renders with it. True when a host was retired.
   * The native program of a site is translated in the memory such a host holds, so it goes before a second try.
   */
  static async retireSite(siteId: string, signature: string, why: string): Promise<boolean> {
    const site = siteId || ThemeRenderHostPool.STANDALONE_SITE;
    if (ThemeRenderHostPool.siteSignatures.get(site) !== signature) return false;
    ThemeRenderHostPool.siteSignatures.delete(site);
    ThemeRenderHostPool.wanted.delete(site);
    ThemeRenderHostPool.stopWatching(site);
    if ([...ThemeRenderHostPool.siteSignatures.values()].includes(signature)) return false;
    ThemeRenderHostPool.recency = ThemeRenderHostPool.recency.filter((entry) => entry !== signature);
    const pending = ThemeRenderHostPool.hosts.get(signature);
    ThemeRenderHostPool.hosts.delete(signature);
    ThemeRenderIdentities.release(signature);
    console.info(`[frontend] SSR render host retired, ${why}: ${signature}`);
    const host = await pending;
    host?.retire();
    return Boolean(host);
  }

  private static touch(signature: string): void {
    ThemeRenderHostPool.recency = ThemeRenderHostPool.recency.filter((entry) => entry !== signature);
    ThemeRenderHostPool.recency.push(signature);
  }

  /** Drops the least-recently-used hosts above the cap — never the one just requested — and kills their processes. */
  private static evictAbove(cap: number, keep: string): void {
    while (ThemeRenderHostPool.recency.length > cap) {
      const victim = ThemeRenderHostPool.recency.find((entry) => entry !== keep);
      if (!victim) return;
      ThemeRenderHostPool.recency = ThemeRenderHostPool.recency.filter((entry) => entry !== victim);
      const pending = ThemeRenderHostPool.hosts.get(victim);
      ThemeRenderHostPool.hosts.delete(victim);
      void pending?.then((host) => host?.stop());
      ThemeRenderIdentities.release(victim);
      console.info(`[frontend] SSR render host evicted (cap ${cap}): ${victim}`);
    }
  }
}
