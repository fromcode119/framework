import { ThemeRenderIdentities } from '@/lib/ssr/host/theme-render-identities';
import { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';
import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import { ThemeWorldBuilder } from '@/lib/ssr/theme-world-builder';
import { ProgramRenderHost } from '@/lib/ssr/program/program-render-host';
import { ProgramTranslation } from '@/lib/ssr/program/program-translation';
import { ThemeRenderProbe } from '@/lib/ssr/host/theme-render-probe';
import { ThemeRenderHostPool } from '@/lib/ssr/host/theme-render-host-pool';
import { ThemeSsrRuntime } from '@/lib/ssr/theme-ssr-runtime';

/**
 * The resident native program hosts, one per generation, least-recently-used above the operator's cap:
 * the same residency rule as the template and Node render hosts.
 *
 * A request never waits for a translation or a start. Until the generation's host answers, the page renders
 * in the Node world and the translation and start run beside it.
 */
export class ProgramRenderPool {
  private static readonly hosts = new Map<string, Promise<ProgramRenderHost | null>>();
  private static readonly ready = new Map<string, ProgramRenderHost>();
  /** When a generation's last translation or start failed; the next attempt waits `RETRY_AFTER_MS` from it. */
  private static readonly failedAt = new Map<string, number>();
  private static readonly RETRY_AFTER_MS = 60_000;
  /** The longest a native site's page waits for its program to be translated and started. */
  private static readonly NATIVE_WAIT_MS = 15_000;
  /** What the system is given to take back a retired host's memory before the translation is tried again. */
  private static readonly RELEASE_WAIT_MS = 500;
  private static recency: string[] = [];
  /** Each site's current generation, so the one it leaves can be stopped. */
  private static readonly siteKeys = new Map<string, string>();
  /** The sites the native renderer serves (`refuseProblems`): their Node world goes once their program is ready. */
  private static readonly nativeSites = new Set<string>();

  /**
   * The page as the native renderer draws it, or null when it cannot yet (or failed). With `refuseProblems`
   * (native mode) a program lyite.js cannot wholly run is translated, so its problems are known, but never started.
   */
  static async render(args: { generation: ThemeSsrGeneration; settings: ThemeRenderSettings; frontendDir: string; request: IThemeRenderRequest; siteId: string; refuseProblems?: boolean }): Promise<ThemeSsrMarkup | null> {
    const key = args.generation.token;
    ProgramRenderPool.touch(key);
    ProgramRenderPool.moveSite(args.siteId, key);
    if (args.refuseProblems) ProgramRenderPool.nativeSites.add(args.siteId);
    else ProgramRenderPool.nativeSites.delete(args.siteId);
    ProgramRenderPool.evictAbove(args.settings.generationCap, key);
    let host = ProgramRenderPool.ready.get(key);
    if (!host?.isAlive) {
      const starting = ProgramRenderPool.ensureStarting(key, args, host ?? null);
      // A native site's first page waits for its program, so the Node world that would draw it meanwhile never
      // starts to take the memory the translation needs. A program that is slow is not waited for.
      if (!args.refuseProblems || !starting) return null;
      host = (await ProgramRenderPool.within(starting, ProgramRenderPool.NATIVE_WAIT_MS)) ?? undefined;
      if (!host?.isAlive) return null;
    }
    const parts = await host.render(args.request);
    return parts ? ThemeSsrMarkup.fromParts(parts) : null;
  }

  private static ensureStarting(key: string, args: { generation: ThemeSsrGeneration; settings: ThemeRenderSettings; frontendDir: string; request: IThemeRenderRequest; siteId: string; refuseProblems?: boolean }, dead: ProgramRenderHost | null): Promise<ProgramRenderHost | null> | null {
    if (dead) {
      ProgramRenderPool.ready.delete(key);
      ProgramRenderPool.hosts.delete(key);
      dead.stop();
    }
    const existing = ProgramRenderPool.hosts.get(key);
    if (existing) return existing;
    if (Date.now() - (ProgramRenderPool.failedAt.get(key) ?? 0) < ProgramRenderPool.RETRY_AFTER_MS) return null;
    const pending: Promise<ProgramRenderHost | null> = ProgramRenderPool.start(args).then((host) => {
      const current = ProgramRenderPool.hosts.get(key) === pending;
      if (host?.isAlive) {
        ProgramRenderPool.failedAt.delete(key);
        if (current) {
          ProgramRenderPool.ready.set(key, host);
          ProgramRenderPool.retireNodeWorlds(key, args.generation);
        } else host.stop();
        return current ? host : null;
      }
      ProgramRenderPool.failedAt.set(key, Date.now());
      if (current) ProgramRenderPool.hosts.delete(key);
      if (host) ProgramRenderPool.releaseAfter(args.generation, host);
      return null;
    });
    ProgramRenderPool.hosts.set(key, pending);
    return pending;
  }

  /** The answer of `pending`, or null when it takes longer than `ms`. */
  private static within<T>(pending: Promise<T>, ms: number): Promise<T | null> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), ms);
    });
    return Promise.race([pending, late]).finally(() => clearTimeout(timer));
  }

  private static async start(args: { generation: ThemeSsrGeneration; settings: ThemeRenderSettings; frontendDir: string; request: IThemeRenderRequest; siteId: string; refuseProblems?: boolean }): Promise<ProgramRenderHost | null> {
    const { generation, settings, frontendDir } = args;
    // What each plugin provides, written into the program so it loads a plugin when a page needs it. Asked for
    // only when the program is translated; the native world bakes no URL, so the api base is not needed.
    const provisions = () => ThemeRenderProbe.provisionsFor(generation, settings, frontendDir, {
      config: args.request.config, publicApiBaseUrl: '', themesDir: ThemeSsrRuntime.themesDir(), pluginsDir: ThemeSsrRuntime.pluginsDir(), frontendDir,
    });
    const translate = () => ProgramTranslation.programFor(generation, frontendDir, ThemeWorldBuilder.pluginsWithServerBundle(), provisions);
    let program = await translate();
    // A translation that stopped for want of memory while this site's Node world holds some is tried once more
    // with that world gone; only then does the site stay on Node.
    if (!program && args.refuseProblems && ProgramTranslation.ranOutOfMemory(generation) && await ThemeRenderHostPool.retireSite(args.siteId, generation.signature, 'its native program ran out of memory beside it')) {
      await new Promise((resolve) => setTimeout(resolve, ProgramRenderPool.RELEASE_WAIT_MS));
      program = await translate();
    }
    if (!program) return null;
    if (args.refuseProblems && ProgramTranslation.problemsOf(args.generation)?.length) return null;
    const host = new ProgramRenderHost(args.generation, args.settings, args.frontendDir);
    try {
      if (await host.start(program)) {
        // A fresh program has not loaded what its pages import lazily, so its first render shows those parts as
        // boundaries left to the browser, as a fresh Node world would. The page that started it is drawn once and
        // set aside, so the first visitor it serves gets the whole page.
        await host.render(args.request);
        return host;
      }
    } catch (error) {
      console.warn(`[frontend] program host for ${args.generation.signature} could not start: ${error instanceof Error ? error.message : String(error)}`);
    }
    host.stop();
    return host;
  }

  /**
   * The Node render hosts that drew the pages of the program's native sites while it was translated and started
   * go as soon as it is ready. Retired only by the next page the program served, a quiet site's Node host stayed
   * resident, wholly swapped out, beside the program that had replaced it.
   */
  private static retireNodeWorlds(key: string, generation: ThemeSsrGeneration): void {
    for (const [siteId, siteKey] of ProgramRenderPool.siteKeys) {
      if (siteKey === key && ProgramRenderPool.nativeSites.has(siteId)) ThemeRenderHostPool.leave(siteId, generation.signature);
    }
  }

  /** The generation's uid goes back to the range only once its process is gone and no host took it over. */
  private static releaseAfter(generation: ThemeSsrGeneration, host: ProgramRenderHost): void {
    void host.exited.then(() => {
      if (!ProgramRenderPool.hosts.has(generation.token)) ThemeRenderIdentities.release(`program:${generation.signature}`);
    });
  }

  private static touch(key: string): void {
    ProgramRenderPool.recency = [...ProgramRenderPool.recency.filter((entry) => entry !== key), key];
  }

  /**
   * Records the site's current generation; the one it left is stopped once no site renders with it. Without
   * this, a plugin update left the old program's process resident beside the new one until the cap pushed it
   * out — a second copy of the largest site's world.
   */
  private static moveSite(siteId: string, key: string): void {
    const previous = ProgramRenderPool.siteKeys.get(siteId);
    ProgramRenderPool.siteKeys.set(siteId, key);
    if (!previous || previous === key || [...ProgramRenderPool.siteKeys.values()].includes(previous)) return;
    ProgramRenderPool.drop(previous);
  }

  private static evictAbove(cap: number, keep: string): void {
    while (ProgramRenderPool.recency.length > cap) {
      const victim = ProgramRenderPool.recency.find((entry) => entry !== keep);
      if (!victim) return;
      ProgramRenderPool.drop(victim);
    }
  }

  private static drop(key: string): void {
    ProgramRenderPool.recency = ProgramRenderPool.recency.filter((entry) => entry !== key);
    const pending = ProgramRenderPool.hosts.get(key);
    ProgramRenderPool.hosts.delete(key);
    ProgramRenderPool.ready.delete(key);
    void pending?.then((host) => {
      if (!host) return;
      host.stop();
      ProgramRenderPool.releaseAfter(host.generation, host);
    });
  }
}
