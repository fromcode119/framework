import { ThemeRenderSettings, ThemeSsrGeneration, IPluginProvisions } from '@fromcode119/document-plan';
import { ThemeRenderHost } from '@/lib/ssr/host/theme-render-host';
import { IThemeRenderBoot } from '@/lib/ssr/host/interfaces/theme-render-boot.interface';

/**
 * Each generation's index of what its plugins provide, made once per storefront process by a render host
 * started for it alone (`ThemeRenderHost.probe`), for the Node world and the native program alike.
 *
 * A world given the index loads a plugin only when a page needs it; a world without one loads them all at
 * boot. So a probe that fails costs memory, never a page, and is tried again for the next world.
 */
export class ThemeRenderProbe {
  /** Generations remembered; an index is a few kilobytes, and a site moves to a new generation on each update. */
  private static readonly KEPT = 32;

  private static readonly answers = new Map<string, Promise<IPluginProvisions | null>>();
  /** The probes still waited for. */
  private static readonly running = new Map<string, ThemeRenderHost>();

  /** Null when this deployment has no render host bundle to probe with, or the probe failed. */
  static provisionsFor(generation: ThemeSsrGeneration, settings: ThemeRenderSettings, frontendDir: string, boot: IThemeRenderBoot): Promise<IPluginProvisions | null> {
    const kept = ThemeRenderProbe.answers.get(generation.token);
    if (kept) return kept;
    if (!ThemeRenderHost.available(frontendDir)) return Promise.resolve(null);
    const started = Date.now();
    const host = new ThemeRenderHost(generation, settings, frontendDir);
    ThemeRenderProbe.running.set(generation.token, host);
    const run = host.probe({ ...boot, provisions: null })
      .then((provisions) => {
        if (provisions) {
          const deferred = Object.values(provisions.plugins).filter((plugin) => !plugin.boot).length;
          console.info(`[frontend] SSR plugin index for ${generation.signature} in ${Date.now() - started} ms: ${deferred} of ${Object.keys(provisions.plugins).length} plugin(s) load when a page needs them`);
        }
        return provisions;
      }, (error: unknown) => {
        console.warn(`[frontend] SSR plugin index for ${generation.signature} not made, every plugin loads with the world: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      });
    ThemeRenderProbe.answers.set(generation.token, run);
    void run.then((provisions) => {
      if (ThemeRenderProbe.running.get(generation.token) === host) ThemeRenderProbe.running.delete(generation.token);
      if (!provisions && ThemeRenderProbe.answers.get(generation.token) === run) ThemeRenderProbe.answers.delete(generation.token);
    });
    while (ThemeRenderProbe.answers.size > ThemeRenderProbe.KEPT) ThemeRenderProbe.answers.delete(ThemeRenderProbe.answers.keys().next().value as string);
    return run;
  }

  /** No site is drawn by the generation any more: its probe, when one still runs, is not waited for. */
  static abandon(token: string): void {
    ThemeRenderProbe.running.get(token)?.stop();
  }
}
