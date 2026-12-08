import { PluginChannel } from '@fromcode119/core/process';
import { IMessagePort } from '@fromcode119/core/process';
import { ThemeRenderGuestMemory } from '@/lib/ssr/host/theme-render-guest-memory';
import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { ThemeWorldBuilder } from '@/lib/ssr/theme-world-builder';
import { ThemeWorldRenderer } from '@/lib/ssr/theme-world-renderer';
import { IThemeRenderBoot } from '@/lib/ssr/host/interfaces/theme-render-boot.interface';
import { IThemeRenderWireRequest } from '@/lib/ssr/host/interfaces/theme-render-wire-request.interface';
import { IThemeSsrMarkupParts } from '@/lib/ssr/interfaces/theme-ssr-markup-parts.interface';
import { IPluginProvisions } from '@/lib/ssr/interfaces/plugin-provisions.interface';
import { IThemeWorld } from '@/lib/ssr/interfaces/theme-world.interface';

/**
 * The render host's side: builds ONE world at boot and renders pages for it until told to stop.
 *
 * The two directory paths arrive in the boot message and are placed into this process's (otherwise
 * empty) environment because `ThemeSsrRuntime` reads them from there — the same code the storefront
 * runs in-process, unchanged.
 */
export class ThemeRenderGuest {
  private readonly channel: PluginChannel;
  private world: IThemeWorld | null = null;
  private generation: ThemeSsrGeneration | null = null;
  private readonly memory = new ThemeRenderGuestMemory();

  constructor(port: IMessagePort) {
    this.channel = new PluginChannel(port);
    this.channel.serve((type, payload) => this.handle(type, payload));
  }

  private async handle(type: string, payload: any): Promise<unknown> {
    switch (type) {
      case 'boot': return this.boot(payload as IThemeRenderBoot);
      case 'probe': return this.probe(payload as IThemeRenderBoot);
      case 'render': return this.render(payload as IThemeRenderWireRequest);
      case 'ping': return 'pong';
      case 'stop': setImmediate(() => process.exit(0)); return true;
      default: throw new Error(`render-guest: unknown message "${type}"`);
    }
  }

  private async boot(boot: IThemeRenderBoot): Promise<{ ready: boolean; signature: string }> {
    this.generation = ThemeRenderGuest.enter(boot);
    this.world = this.generation.themeSlug ? await ThemeWorldBuilder.build(this.generation, boot.publicApiBaseUrl, boot.provisions ?? null) : null;
    this.memory.afterBoot();
    return { ready: this.world !== null, signature: this.generation.signature };
  }

  /** What each of the site's plugins provides — this process then has every bundle loaded, and is stopped. */
  private async probe(boot: IThemeRenderBoot): Promise<IPluginProvisions | null> {
    const generation = ThemeRenderGuest.enter(boot);
    return generation.themeSlug ? ThemeWorldBuilder.probe(generation, boot.publicApiBaseUrl) : null;
  }

  private static enter(boot: IThemeRenderBoot): ThemeSsrGeneration {
    process.env.THEMES_DIR = boot.themesDir;
    process.env.PLUGINS_DIR = boot.pluginsDir;
    process.chdir(boot.frontendDir);
    return ThemeSsrGeneration.from(boot.config);
  }

  /** The config and dictionaries sent so far, by fingerprint; least recently used first out. */
  private readonly kept = new Map<string, Record<string, unknown>>();
  private static readonly KEPT_MAX = 16;

  private take(ref: string, value: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
    if (value) this.kept.set(ref, value);
    const found = this.kept.get(ref);
    if (!found) return undefined;
    this.kept.delete(ref);
    this.kept.set(ref, found);
    while (this.kept.size > ThemeRenderGuest.KEPT_MAX) this.kept.delete(this.kept.keys().next().value as string);
    return found;
  }

  private async render(wire: IThemeRenderWireRequest): Promise<IThemeSsrMarkupParts | { missingRef: true } | null> {
    if (!this.world || !this.generation) throw new Error('render-guest: render before boot');
    const { refs, config: sentConfig, serverTranslations: sentTranslations, ...request } = wire;
    const config = this.take(refs.config, sentConfig);
    const serverTranslations = this.take(refs.serverTranslations, sentTranslations);
    if (!config || !serverTranslations) return { missingRef: true };
    const markup = await ThemeWorldRenderer.renderOnDemand({
      ...this.world,
      signature: this.generation.signature,
      themeSlug: this.generation.themeSlug,
      ...request,
      config,
      serverTranslations,
    });
    this.memory.afterRender();
    return markup ? markup.toParts() : null;
  }
}
