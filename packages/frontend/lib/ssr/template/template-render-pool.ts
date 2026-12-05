import { ApiPathUtils } from '@fromcode119/core/client';
import { StorefrontContentContract } from '@/lib/storefront-content-contract';
import { ThemeRenderIdentities } from '@/lib/ssr/host/theme-render-identities';
import type { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import type { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';
import type { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { TemplateRenderHost } from '@/lib/ssr/template/template-render-host';
import { TemplateTranslations } from '@/lib/ssr/template/template-translations';

/**
 * The resident template hosts, one per generation signature, least-recently-used above the operator's
 * cap — the same residency rule as the Node render hosts. A site that moves to a new generation retires
 * the host it leaves once no other site renders with it.
 */
export class TemplateRenderPool {
  private static readonly hosts = new Map<string, Promise<TemplateRenderHost | null>>();
  private static recency: string[] = [];
  private static readonly siteSignatures = new Map<string, string>();
  /** A plugin's template for the content display slot: `plugins/<slug>/slots/<slot>.html`. */
  private static readonly DISPLAY_TEMPLATE = `/slots/${StorefrontContentContract.DISPLAY_SLOT}.html`;
  /** A theme's templates for plugin blocks it draws itself. */
  private static readonly THEME_BLOCKS = 'blocks/';

  /** The page as markup, `'missing'` when its templates are incomplete, null when the renderer failed. */
  static async render(args: {
    generation: ThemeSsrGeneration;
    settings: ThemeRenderSettings;
    frontendDir: string;
    themesDir: string;
    pluginsDir: string;
    request: IThemeRenderRequest;
    siteId: string;
  }): Promise<ThemeSsrMarkup | 'missing' | null> {
    const { generation, settings, request } = args;
    // A page with a recipe is drawn by the default design a plugin registers for it, not by the content
    // slot; that lookup runs in the component world, so such a page is rendered there.
    if ((request.content as Record<string, unknown> | null)?.recipe) return 'missing';
    const key = generation.signature;
    TemplateRenderPool.touch(key);
    // Look up and register with no await in between, so concurrent requests share one start.
    let pending = TemplateRenderPool.hosts.get(key) ?? TemplateRenderPool.begin(key, args);
    let host = await pending;
    if (!host?.isAlive && TemplateRenderPool.hosts.get(key) === pending) {
      host?.stop();
      pending = TemplateRenderPool.begin(key, args);
      host = await pending;
    } else if (!host?.isAlive) {
      host = await (TemplateRenderPool.hosts.get(key) ?? TemplateRenderPool.begin(key, args));
    }
    TemplateRenderPool.moveSite(args.siteId, key);
    TemplateRenderPool.evictAbove(settings.generationCap, key);
    if (!host) return null;

    const { serverTranslations, ...rest } = request;
    const t = TemplateTranslations.effective({ generation, themesDir: args.themesDir, pluginsDir: args.pluginsDir, serverTranslations, locale: request.locale });
    const report = await host.render({ ...rest, t, platform: TemplateRenderPool.platform(generation, args.pluginsDir) });
    if (report === 'missing' || report === null) return report;
    // As `PluginUsageTracker` counts the owner of every component a slot or override renders: a plugin
    // whose templates drew part of the page, and the theme when one of its `blocks/` templates stood in
    // for a plugin's block — the template twin of a component the theme registers over a plugin's.
    const owners = report.templates.map((name) => (name.startsWith('plugins/') ? name.split('/')[1] : name.startsWith(TemplateRenderPool.THEME_BLOCKS) ? generation.themeSlug : ''));
    const usedPlugins = [...new Set(owners.filter(Boolean))].sort();
    const rendersContentSlot = report.templates.some((name) => name.startsWith('plugins/') && name.endsWith(TemplateRenderPool.DISPLAY_TEMPLATE));
    return ThemeSsrMarkup.from(report.html, rendersContentSlot, usedPlugins, report.reads.t ?? []);
  }

  /**
   * What the platform tells a page's templates, which a component would have asked the framework for:
   * where the theme's own files are served (`ThemeAssets` / `ApiPathUtils.themeUiAssetPath` — the page
   * prints it relative), and which active plugins ship a template for each storefront slot, so a theme
   * includes a slot without naming the plugin that fills it.
   */
  private static platform(generation: ThemeSsrGeneration, pluginsDir: string): Record<string, unknown> {
    const slot = StorefrontContentContract.DISPLAY_SLOT;
    return {
      themeAssets: ApiPathUtils.themeUiAssetPath(generation.themeSlug),
      slots: { [slot]: TemplateRenderHost.slotTemplates(generation, pluginsDir, slot) },
    };
  }

  private static begin(key: string, args: StartArgs): Promise<TemplateRenderHost | null> {
    const pending: Promise<TemplateRenderHost | null> = TemplateRenderPool.start(key, args).then((host) => {
      if (host.isAlive) return host;
      // Forget the failed start so the next request retries — unless a newer start already took its
      // place — and only then hand its uid back, once its process is gone.
      if (TemplateRenderPool.hosts.get(key) === pending) TemplateRenderPool.hosts.delete(key);
      TemplateRenderPool.releaseAfter(key, host);
      return null;
    });
    TemplateRenderPool.hosts.set(key, pending);
    return pending;
  }

  /** The host, alive when it started; a host that did not start is already stopped. */
  private static async start(key: string, args: StartArgs): Promise<TemplateRenderHost> {
    const host = new TemplateRenderHost(args.generation, args.settings, args.frontendDir);
    try {
      if (await host.start(args.themesDir, args.pluginsDir)) return host;
    } catch (error) {
      console.warn(`[frontend] template host for ${key} could not start: ${error instanceof Error ? error.message : String(error)}`);
    }
    host.stop();
    return host;
  }

  /** The signature's uid goes back to the range only once its process is gone and no host took it over. */
  private static releaseAfter(key: string, host: TemplateRenderHost): void {
    void host.exited.then(() => {
      if (!TemplateRenderPool.hosts.has(key)) ThemeRenderIdentities.release(`template:${key}`);
    });
  }

  private static moveSite(siteId: string, signature: string): void {
    const previous = TemplateRenderPool.siteSignatures.get(siteId);
    TemplateRenderPool.siteSignatures.set(siteId, signature);
    if (!previous || previous === signature || [...TemplateRenderPool.siteSignatures.values()].includes(previous)) return;
    TemplateRenderPool.drop(previous);
  }

  private static touch(signature: string): void {
    TemplateRenderPool.recency = [...TemplateRenderPool.recency.filter((entry) => entry !== signature), signature];
  }

  private static evictAbove(cap: number, keep: string): void {
    while (TemplateRenderPool.recency.length > cap) {
      const victim = TemplateRenderPool.recency.find((entry) => entry !== keep);
      if (!victim) return;
      TemplateRenderPool.drop(victim);
    }
  }

  private static drop(signature: string): void {
    TemplateRenderPool.recency = TemplateRenderPool.recency.filter((entry) => entry !== signature);
    const pending = TemplateRenderPool.hosts.get(signature);
    TemplateRenderPool.hosts.delete(signature);
    void pending?.then((host) => {
      if (!host) return;
      host.stop();
      TemplateRenderPool.releaseAfter(signature, host);
    });
  }
}

type StartArgs = { generation: ThemeSsrGeneration; settings: ThemeRenderSettings; frontendDir: string; themesDir: string; pluginsDir: string };
