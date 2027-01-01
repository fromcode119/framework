import { ApiPathUtils, ApiScopeClient, ClientRuntimeConstants, FrontendAssetVersionUrlService, PluginFrontendRuntimeUtils, SystemApiPaths } from '@fromcode119/core/client';
import { OpenFeatures, PluginRuntimeValue } from '@fromcode119/react';
import { AdminConstants } from '@/lib/constants/admin.constants';

/**
 * What the account pages of a customers' console run on: the SITE, as its own visitor.
 *
 * A customers' console is the console of the workspace a site sold the person, so everything else in it
 * speaks for that workspace. The person's account with the site — their subscription, support, profile —
 * belongs to the site, so these pages send their requests as the site's own pages do (the storefront
 * client header) and the API answers them for the site that owns this host, authenticated by the console
 * session (AdminTenantResolver.customerConsoleWorkspace). The panels are the site's own: the framework's,
 * and those its plugins ship for its account page, loaded from the site's plugin list.
 */
export class ConsoleAccountRuntime {
  private static readonly SURFACE = { [ClientRuntimeConstants.CLIENT_HEADER]: ClientRuntimeConstants.CLIENT_TYPES.FRONTEND_UI };
  private static readonly loaded = new Set<string>();

  private static readonly MISSING = '\u0000';

  private constructor(
    private readonly api: any,
    private readonly plugins: any,
    readonly globalSettings: Record<string, any>,
    private readonly words: Record<string, any>,
  ) {}

  /**
   * The console's current runtime with the site's api, plugin clients and settings in it. Made from the
   * LIVE console runtime on every render (its translations grow as plugins register theirs); a word the
   * console does not know comes from the site's own words, which the console never loaded.
   */
  over(outer: PluginRuntimeValue): PluginRuntimeValue {
    const translation = outer.translation;
    const t = (key: string, params?: Record<string, unknown>, fallback?: string): string => {
      const own = translation?.t?.(key, params, ConsoleAccountRuntime.MISSING);
      if (own && own !== ConsoleAccountRuntime.MISSING && own !== key) return own;
      const word = String(key).split('.').reduce<any>((node, part) => (node && typeof node === 'object' ? node[part] : undefined), this.words);
      if (typeof word === 'string') return word.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => (params && name in params ? String(params[name]) : match));
      return fallback ?? key;
    };
    return { ...outer, api: this.api, plugins: this.plugins, globalSettings: this.globalSettings, translation: { ...translation, t } };
  }

  /** Loads the site's account panels and returns the runtime they render with. */
  static async open(outer: PluginRuntimeValue): Promise<ConsoleAccountRuntime> {
    const api = ConsoleAccountRuntime.siteApi(outer.api);
    const locale = String(outer.locale || '').trim() || 'en';
    const [config, words] = await Promise.all([
      api.get(SystemApiPaths.ALL.SYSTEM.FRONTEND),
      // The site's own words — its plugins' among them; the console loaded only its workspace's.
      api.get(`${SystemApiPaths.ALL.SYSTEM.I18N}?locale=${encodeURIComponent(locale)}`, { silent: true }).catch(() => null),
      OpenFeatures.load(api),
    ]);
    const plugins: any[] = Array.isArray(config?.plugins) ? config.plugins : [];
    ConsoleAccountRuntime.mountCss(plugins);
    await Promise.all(plugins.map((plugin) => ConsoleAccountRuntime.load(plugin)));
    return new ConsoleAccountRuntime(
      api,
      ConsoleAccountRuntime.siteRegistry(outer.plugins, api),
      config?.settings && typeof config.settings === 'object' ? config.settings : {},
      words && typeof words === 'object' ? words : {},
    );
  }

  /** The console's own requester, sending every request as the site's page would. */
  private static siteApi(api: any): any {
    // Never from the console's GET memo nor the browser's cache: both are keyed by address alone, and the
    // console asks the same addresses (`/system/frontend`, `/system/i18n`, `/auth/me/…`) for its workspace —
    // a shared answer would be the wrong site's.
    const as = (options?: any) => ({ ...options, noDedupe: true, cache: 'no-store', headers: { ...(options?.headers || {}), ...ConsoleAccountRuntime.SURFACE } });
    return {
      ...api,
      get: (path: string, options?: any) => api.get(path, as(options)),
      post: (path: string, body?: any, options?: any) => api.post(path, body, as(options)),
      put: (path: string, body?: any, options?: any) => api.put(path, body, as(options)),
      patch: (path: string, body?: any, options?: any) => api.patch(path, body, as(options)),
      delete: (path: string, options?: any) => api.delete(path, as(options)),
      download: (path: string, options?: any) => api.download(path, as(options)),
    };
  }

  /** Plugin clients registered for the console, re-pointed at the site. */
  private static siteRegistry(registry: any, api: any): any {
    return {
      ...registry,
      api,
      getPluginApi: (namespace: string, slug: string) => {
        const client = registry?.getPluginApi?.(namespace, slug);
        return client instanceof ApiScopeClient ? client.withRequester(api) : client;
      },
    };
  }

  /** A plugin's storefront module registers its account panels into the `account.panels` slot. */
  private static async load(plugin: any): Promise<void> {
    if (!PluginFrontendRuntimeUtils.loadsOwnFrontendRuntime(plugin)) return;
    const entry = String(plugin.ui.frontendEntry || plugin.ui.entry).trim();
    const url = FrontendAssetVersionUrlService.appendVersion(
      ApiPathUtils.pluginUiAssetUrl(AdminConstants.API_BASE_URL, plugin.slug, entry),
      plugin.version || plugin.manifest?.version,
    );
    if (ConsoleAccountRuntime.loaded.has(url)) return;
    ConsoleAccountRuntime.loaded.add(url);
    await import(/* webpackIgnore: true */ url).catch((error) => {
      ConsoleAccountRuntime.loaded.delete(url);
      console.warn(`[Account] ${plugin.slug} could not be loaded`, error);
    });
  }

  private static mountCss(plugins: any[]): void {
    for (const plugin of plugins) {
      const css = plugin?.ui?.css;
      for (const style of (Array.isArray(css) ? css : css ? [css] : []) as string[]) {
        const href = FrontendAssetVersionUrlService.appendVersion(
          ApiPathUtils.pluginUiAssetUrl(AdminConstants.API_BASE_URL, plugin.slug, style),
          plugin.version || plugin.manifest?.version,
        );
        if (document.head.querySelector(`link[href="${CSS.escape(href)}"]`)) continue;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        document.head.appendChild(link);
      }
    }
  }
}
