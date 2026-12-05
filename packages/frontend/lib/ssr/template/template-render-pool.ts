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
    const key = generation.signature;
    TemplateRenderPool.touch(key);
    let host = await TemplateRenderPool.hosts.get(key);
    if (!host?.isAlive) {
      const starting = TemplateRenderPool.start(args);
      TemplateRenderPool.hosts.set(key, starting);
      host = await starting;
    }
    TemplateRenderPool.moveSite(args.siteId, key);
    TemplateRenderPool.evictAbove(settings.generationCap, key);
    if (!host) return null;

    const { serverTranslations, ...rest } = request;
    const t = TemplateTranslations.effective({ generation, themesDir: args.themesDir, pluginsDir: args.pluginsDir, serverTranslations, locale: request.locale });
    const report = await host.render({ ...rest, t });
    if (report === 'missing' || report === null) return report;
    const usedPlugins = [...new Set(report.templates.filter((name) => name.startsWith('plugins/')).map((name) => name.split('/')[1]))].sort();
    const recipe = (request.content as Record<string, unknown> | null)?.recipe;
    const rendersContentSlot = !recipe && report.templates.some((name) => name.startsWith('plugins/') && name.endsWith(TemplateRenderPool.DISPLAY_TEMPLATE));
    return ThemeSsrMarkup.from(report.html, rendersContentSlot, usedPlugins, report.reads.t ?? []);
  }

  private static async start(args: { generation: ThemeSsrGeneration; settings: ThemeRenderSettings; frontendDir: string; themesDir: string; pluginsDir: string }): Promise<TemplateRenderHost | null> {
    const host = new TemplateRenderHost(args.generation, args.settings, args.frontendDir);
    try {
      if (await host.start(args.themesDir, args.pluginsDir)) return host;
    } catch (error) {
      console.warn(`[frontend] template host for ${args.generation.signature} could not start: ${error instanceof Error ? error.message : String(error)}`);
    }
    host.stop();
    TemplateRenderPool.hosts.delete(args.generation.signature);
    ThemeRenderIdentities.release(`template:${args.generation.signature}`);
    return null;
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
    void pending?.then((host) => host?.stop());
    ThemeRenderIdentities.release(`template:${signature}`);
  }
}
