import { RenderRegistrationTrace } from '@fromcode119/core/client';
import { ServerPluginContext } from '@/lib/ssr/server-plugin-context';
import { ThemeServerRegistry } from '@/lib/ssr/theme-server-registry';
import { ThemeServerRegistryState } from '@/lib/ssr/theme-server-registry-state';
import { IPluginDemand } from '@/lib/ssr/interfaces/plugin-demand.interface';
import { IPluginProvision } from '@/lib/ssr/interfaces/plugin-provision.interface';
import { IPluginProvisions } from '@/lib/ssr/interfaces/plugin-provisions.interface';

/**
 * The plugins of one server-render world, loaded when a page needs them rather than all at boot.
 *
 * A world used to import every plugin the site runs before its first page, so its memory grew with the
 * number of plugins installed, whether or not a page ever rendered one of them. With an index of what each
 * plugin's bundle provides (`IPluginProvisions`), the world boots with the theme and the plugins every page
 * goes through, and each render says what it looked up (`IPluginDemand`). When a lookup hit a key that a
 * plugin not yet loaded provides, the world loads that plugin — on the server, before the page is sent —
 * and renders the page again, until a render asks for nothing new. A loaded plugin stays for the world's
 * life. Every registration is placed by the plugin's rank in the generation's order
 * (`ThemeServerRegistryState`), so the page is the one a world holding every plugin renders.
 *
 * Without an index (it could not be made), every plugin loads at boot, as before.
 */
export class ThemeWorldPlugins implements IPluginDemand {
  private readonly loaded = new Set<string>();
  private readonly wanted = new Set<string>();
  /** `kind` + `key` → the plugins that provide it, in the generation's order. */
  private readonly providers = new Map<string, string[]>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly signature: string,
    /** The generation's plugins in the order a world loading all of them loads them. */
    private readonly order: readonly string[],
    private readonly provisions: IPluginProvisions | null,
    private readonly importPlugin: (slug: string) => Promise<unknown>,
    private readonly wrap: (component: unknown) => unknown,
  ) {
    for (const slug of order) {
      const provision = provisions?.plugins[slug];
      if (!provision) continue;
      for (const [kind, keys] of ThemeWorldPlugins.keysOf(provision)) {
        for (const key of keys) {
          const id = ThemeWorldPlugins.id(kind, key);
          this.providers.set(id, [...(this.providers.get(id) ?? []), slug]);
        }
      }
    }
  }

  /**
   * Load the plugins every page needs into the generation being built, in order: all of them without an
   * index, else those the index marks `boot` and any it does not know.
   */
  async boot(state: ThemeServerRegistryState): Promise<void> {
    for (const slug of this.order) {
      if (this.deferred(slug)) continue;
      await this.loadInto(state, slug);
    }
    state.enter(0);
  }

  /** Whether some plugin of the world is not loaded yet — when none is, a render need not say what it read. */
  get pending(): boolean {
    return this.loaded.size < this.order.length;
  }

  /** The plugins loaded so far, in order. Diagnostic. */
  loadedSlugs(): string[] {
    return this.order.filter((slug) => this.loaded.has(slug));
  }

  need(kind: string, key: string): void {
    if (kind === ServerPluginContext.TRANSLATION) {
      this.needTranslation(key);
      return;
    }
    this.want(this.providers.get(ThemeWorldPlugins.id(kind, key)));
  }

  needEvery(kind: string): void {
    for (const slug of this.order) {
      const provision = this.provisions?.plugins[slug];
      if (!provision || this.loaded.has(slug)) continue;
      const keys = ThemeWorldPlugins.keysOf(provision).find(([of]) => of === kind)?.[1] ?? [];
      if (keys.length) this.wanted.add(slug);
    }
  }

  /** The plugins the last render asked for and the world does not hold, in order; the demand is cleared. */
  takeWanted(): string[] {
    const wanted = this.order.filter((slug) => this.wanted.has(slug) && !this.loaded.has(slug));
    this.wanted.clear();
    return wanted;
  }

  /**
   * Load `slugs` into the published generation. One load at a time: the registry stages one bundle set per
   * process, and two renders asking for the same plugin load it once.
   */
  load(slugs: string[]): Promise<void> {
    const run = this.queue.then(() => ThemeServerRegistry.extendGeneration(this.signature, async (delta) => {
      for (const slug of slugs) {
        if (!this.loaded.has(slug)) await this.loadInto(delta, slug);
      }
    }, this.wrap));
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** A key read as a path (`a.b.c`) is provided by a plugin whose copy has `a`, `a.b` or `a.b.c` at the top. */
  private needTranslation(path: string): void {
    if (!path) {
      this.needEvery(ServerPluginContext.TRANSLATION);
      return;
    }
    let prefix = '';
    for (const part of path.split('.')) {
      prefix = prefix ? `${prefix}.${part}` : part;
      this.want(this.providers.get(ThemeWorldPlugins.id(ServerPluginContext.TRANSLATION, prefix)));
    }
  }

  private want(slugs: string[] | undefined): void {
    if (!slugs) return;
    for (const slug of slugs) if (!this.loaded.has(slug)) this.wanted.add(slug);
  }

  private deferred(slug: string): boolean {
    const provision = this.provisions?.plugins[slug];
    return Boolean(provision) && !provision!.boot;
  }

  /** Marked loaded before the import, so a bundle that fails is not asked for again by every render. */
  private async loadInto(state: ThemeServerRegistryState, slug: string): Promise<void> {
    this.loaded.add(slug);
    state.enter(this.order.indexOf(slug) + 1);
    await this.importPlugin(slug);
  }

  private static keysOf(provision: IPluginProvision): Array<[string, string[]]> {
    return [
      [ServerPluginContext.SLOT, provision.slots],
      [ServerPluginContext.OVERRIDE, provision.overrides],
      [ServerPluginContext.API, provision.apis],
      [ServerPluginContext.TRANSLATION, provision.translations],
      [RenderRegistrationTrace.DESIGN, provision.designs],
    ];
  }

  private static id(kind: string, key: string): string {
    return `${kind}\n${key}`;
  }
}
