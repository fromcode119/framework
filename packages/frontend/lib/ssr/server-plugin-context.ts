import { FrontendI18nService } from '@fromcode119/react/context/frontend-i18n-service';
import { ThemeServerRegistry } from '@/lib/ssr/theme-server-registry';
import { ServerPluginApiSubscription } from '@/lib/ssr/server-plugin-api-subscription';
import { ServerTranslator } from '@/lib/ssr/server-translator';
import { IPluginDemand } from '@/lib/ssr/interfaces/plugin-demand.interface';

/**
 * The plugin-context value a theme is pre-rendered against — the server twin of what
 * `ContextProviderValueHooks.useContextValue` publishes in the browser.
 *
 * The slices that come from the API (`menuItems`, `settings`, `plugins`, `activeTheme`,
 * `translations`) are filled with REAL data, because the goal is that the markup painted server-side
 * is the markup the theme renders once it has booted client-side: anything left empty here is a
 * visible change — and a scored layout shift — at that swap.
 *
 * `slots` and `overrides` come from whatever theme and plugin bundles the server managed to load —
 * `fieldComponents` stays empty because nothing renders an admin field on the storefront.
 *
 * `api` is null. Nothing in a theme's layout chrome issues a request during render — data-loading
 * components fetch from an effect, which never runs in a synchronous `renderToString`. A layout that does
 * dereference it throws, `ThemeServerRenderer` catches, and the page falls back to today's
 * client-only rendering.
 */
export class ServerPluginContext {
  /** The kinds a render reports to its demand — the names `ThemeWorldPlugins` indexes them by. */
  static readonly SLOT = 'slot';
  static readonly OVERRIDE = 'override';
  static readonly API = 'api';
  static readonly TRANSLATION = 'translation';

  static build(args: {
    /** The generation this render is for — every registry read below is scoped to it. */
    signature: string;
    themeSlug: string;
    config: Record<string, unknown>;
    serverTranslations: Record<string, unknown>;
    /** The framework's own packs (`FrameworkTranslations.packs()`) — the base of the plugin layer. */
    frameworkTranslations: Record<string, Record<string, unknown>>;
    locale: string;
    /**
     * Told what the render looks up, when the world has not loaded every plugin yet: each slot, override,
     * plugin API and translation read. Null when every plugin is loaded — nothing can be missing then.
     */
    demand?: IPluginDemand | null;
  }): Record<string, unknown> {
    const { signature, themeSlug, config, serverTranslations, frameworkTranslations, locale } = args;
    const demand = args.demand ?? null;
    const noop = () => undefined;
    // Two layers, folded separately — the same reduction the browser provider performs, so a theme's
    // copy overrides a plugin default identically on both sides. One shared bucket here would resolve
    // collisions by registration order and swap the wording at hydration.
    // Framework copy first: in the browser it is queued when its module evaluates, ahead of every plugin
    // bundle, so a plugin registering the same key wins on both sides.
    // Only this render's language: a bundle built with every language lazily (`PluginUiLazyJsonPlugin`) then
    // parses just the one it is asked for, and the translator below reads no other bucket anyway.
    const only = FrontendI18nService.localesFor(locale);
    let registered: Record<string, Record<string, unknown>> = FrontendI18nService.foldRegistration({}, frameworkTranslations, only);
    for (const payload of ThemeServerRegistry.translationPayloads(signature)) {
      registered = FrontendI18nService.foldRegistration(registered, payload, only);
    }
    let themeRegistered: Record<string, Record<string, unknown>> = {};
    for (const payload of ThemeServerRegistry.themeTranslationPayloads(signature)) {
      themeRegistered = FrontendI18nService.foldRegistration(themeRegistered, payload, only);
    }
    const translator = new ServerTranslator(serverTranslations, registered, locale, themeRegistered,
      demand ? (path: string) => demand.need(ServerPluginContext.TRANSLATION, path) : null);
    const pluginApiSubscription = new ServerPluginApiSubscription();

    return {
      slots: ServerPluginContext.reported(ThemeServerRegistry.slotMap(signature), demand, ServerPluginContext.SLOT),
      overrides: ServerPluginContext.reported(ThemeServerRegistry.overrideMap(signature), demand, ServerPluginContext.OVERRIDE),
      fieldComponents: {},
      collections: [],
      pluginState: {},
      secondaryPanel: { isOpen: false, activePluginSlug: null, items: [] },

      themeVariables: {},
      themeLayouts: ThemeServerRegistry.layoutsFor(signature, themeSlug),
      themeStyleVariants: ThemeServerRegistry.styleVariantsFor(signature, themeSlug),
      activeTheme: config.activeTheme ?? null,
      menuItems: Array.isArray(config.menu) ? config.menu : [],
      plugins: Array.isArray(config.plugins) ? config.plugins : [],
      settings: (config.settings as Record<string, unknown>) ?? {},

      translations: translator.effective,
      locale,
      t: translator.translate,
      translationPaths: () => translator.paths,
      setLocale: noop,

      refreshVersion: 0,
      isReady: true,
      triggerRefresh: noop,

      emit: noop,
      on: () => noop,
      pluginApiSubscription,
      // Backed by what the plugin bundles actually registered during import. Anything a theme resolves
      // through `usePluginsNamespace` — the content image optimizer above all — depends on these two.
      getPluginApi: (namespace: string, slug: string) => {
        demand?.need(ServerPluginContext.API, `${namespace}:${slug}`);
        return ThemeServerRegistry.pluginApi(signature, namespace, slug);
      },
      hasPluginApi: (namespace: string, slug: string) => {
        demand?.need(ServerPluginContext.API, `${namespace}:${slug}`);
        return ThemeServerRegistry.hasPluginApi(signature, namespace, slug);
      },
      registerPluginApi: noop,
      setPluginState: noop,
      registerContentTransformer: noop,
      registerSlotComponent: noop,
      registerFieldComponent: noop,
      registerOverride: noop,
      registerMenuItem: noop,
      replaceMenuItems: noop,
      registerCollection: noop,
      replaceCollections: noop,
      registerPlugins: noop,
      registerTheme: noop,
      registerSettings: noop,

      loadConfig: async () => ({}),
      getFrontendMetadata: async () => config,
      resolveContent: async () => null,
      api: null,
    };
  }

  /**
   * `map` as the render reads it, telling `demand` each name looked up and when the whole map is
   * enumerated. The map itself, untouched, when there is no demand to tell.
   */
  private static reported<T extends Record<string, unknown>>(map: T, demand: IPluginDemand | null, kind: string): T {
    if (!demand) return map;
    return new Proxy(map, {
      get(target, property, receiver) {
        if (typeof property === 'string') demand.need(kind, property);
        return Reflect.get(target, property, receiver);
      },
      ownKeys(target) {
        demand.needEvery(kind);
        return Reflect.ownKeys(target);
      },
    });
  }
}
