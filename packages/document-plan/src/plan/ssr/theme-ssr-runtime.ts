import NodeModule, { createRequire } from 'node:module';
import { INodeModuleHooks } from '../../interfaces/node-module-hooks.interface';
import { pathToFileURL } from 'node:url';
import { EnvUtils } from '@fromcode119/core/client';
import { ThemeSsrModuleUrl } from './theme-ssr-module-url';
import { ThemeSsrBarrelImports } from './theme-ssr-barrel-imports';

/**
 * The module world a theme's SSR bundle actually runs in — deliberately NOT the one Next bundles.
 *
 * Two resolution facts drive this class, and getting either wrong silently breaks server rendering:
 *
 * 1. **Next bundles `@fromcode119/react` from SOURCE** (`next.config.js` aliases it to `../react/src`),
 *    while `themes/<slug>/ui-ssr/entry.mjs` resolves the same specifier through node_modules to
 *    `packages/react/dist`. Those are two distinct `ContextBridge` classes. Installing the bridge on
 *    the bundled copy therefore captures NOTHING — the theme registers into the other one. So the
 *    bridge, the context Provider, and the render call are all taken from the RUNTIME copy, loaded
 *    here via `createRequire` (which no bundler rewrites).
 *
 * 2. **A theme ships its own `node_modules/react`.** Chakra and emotion inside the theme bundle
 *    resolve to it, so their hooks read a different dispatcher than the one driving the render and
 *    every component throws `Cannot read properties of null (reading 'useMemo')`. React must be a
 *    singleton, so a resolve hook rewrites `react` / `react-dom` / `scheduler` to the framework's copy
 *    for every import originating under the themes directory — and only there, so nothing else in the
 *    process changes resolution.
 *
 * Loaded once per process; the promise itself is the cache.
 */
export class ThemeSsrRuntime {
  /** `react` — the framework's single instance, shared with the theme bundle by the resolve hook. */
  readonly react: any; // eslint-disable-line @typescript-eslint/no-explicit-any

  /**
   * `react-dom/server`'s `renderToString`, bound to the same React instance.
   *
   * `renderToString`, NOT `renderToStaticMarkup`: the storefront runtime hydrates the server markup in
   * place (`hydrateRoot`), and static markup is not hydratable — it omits the `<!-- -->` text separators
   * and the `<!--$-->`/`<!--/$-->` Suspense boundary markers React matches its client tree against. Still
   * synchronous: a Suspense boundary whose child is not resolved renders its fallback as a client-rendered
   * boundary (`<!--$!-->`), which is why the server registry warms every lazy override before rendering.
   */
  readonly renderToString: (element: unknown) => string;

  /** The `ContextBridge` the THEME registers into — `packages/react/dist`, not Next's bundled source. */
  readonly contextBridge: any; // eslint-disable-line @typescript-eslint/no-explicit-any

  /**
   * The `@fromcode119/react` module itself — `PluginContextRegistry`, `Slot`, and the standalone
   * `SlotsContext` / `OverridesContext` / `TranslationContext` that `Slot` and `Override` read directly
   * rather than through the plugin context. All from the copy the bundles use, so provider and consumer
   * are the same context object.
   */
  readonly frameworkReact: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  /**
   * `@fromcode119/core/client` as the plugin and theme bundles resolve it — the SAME module instance, so
   * the registrations their storefront entries make (a plugin's default page designs, through
   * `PluginFrontendLayoutRegistrar`) are readable here. The Next bundle's own copy is a different one.
   */
  readonly frameworkCore: any; // eslint-disable-line @typescript-eslint/no-explicit-any

  private static instance: Promise<ThemeSsrRuntime> | null = null;

  private static hooksInstalled = false;

  private constructor(
    react: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    renderToString: (element: unknown) => string,
    frameworkReact: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    frameworkCore: any, // eslint-disable-line @typescript-eslint/no-explicit-any
  ) {
    this.react = react;
    this.renderToString = renderToString;
    this.frameworkReact = frameworkReact;
    this.frameworkCore = frameworkCore;
    this.contextBridge = frameworkReact.ContextBridge;
  }

  /** Absolute path of the mounted themes directory (`THEMES_DIR`), or `''` when unmounted. */
  static themesDir(): string {
    return EnvUtils.text('THEMES_DIR');
  }

  /** Absolute path of the mounted plugins directory (`PLUGINS_DIR`), or `''` when unmounted. */
  static pluginsDir(): string {
    return EnvUtils.text('PLUGINS_DIR');
  }

  /** Idempotent, process-wide. Rejects when the runtime copies cannot be resolved. */
  static load(): Promise<ThemeSsrRuntime> {
    ThemeSsrRuntime.instance ||= ThemeSsrRuntime.build();
    return ThemeSsrRuntime.instance;
  }

  /**
   * Import a module by absolute path through Node's own ESM loader.
   *
   * The magic comments are load-bearing: without them the bundler tries to resolve a theme path that
   * exists only at runtime, in a directory that is not part of the build.
   *
   * `cacheBuster` is what makes a theme or plugin UPDATE visible without restarting the container.
   * Node's ESM cache is keyed by the resolved URL and never invalidated, so re-importing the same path
   * after `build-plugins.sh` rewrote `entry.mjs` hands back the module that was loaded at boot — and a
   * cached module does not re-run, which matters because these bundles register themselves as a side
   * effect of running. A distinct `?v=` is a distinct URL, so the new file is read and re-executed.
   * Omit it and the module is imported at most once per process, exactly as before.
   */
  static importRuntimeModule(absolutePath: string, cacheBuster = ''): Promise<Record<string, unknown>> {
    const url = pathToFileURL(absolutePath).href;
    const target = cacheBuster ? `${url}?v=${encodeURIComponent(cacheBuster)}` : url;
    return import(/* webpackIgnore: true */ /* turbopackIgnore: true */ target);
  }

  private static async build(): Promise<ThemeSsrRuntime> {
    // Anchor every runtime resolution on `@fromcode119/react`'s own location: that package is what the
    // theme bundle imports, so resolving React the way IT does is what makes the instances identical.
    const appRequire = createRequire(`${process.cwd()}/`);
    const frameworkReactEntry = appRequire.resolve('@fromcode119/react');
    const frameworkRequire = createRequire(frameworkReactEntry);

    ThemeSsrRuntime.installResolveHook(frameworkRequire);

    const react = frameworkRequire('react');
    const reactDomServer = frameworkRequire('react-dom/server');
    const frameworkReact = appRequire('@fromcode119/react');
    // Every language of the framework's own copy: the barrel carries English only, because the storefront
    // runtime ships the barrel and a visitor needs just the page's language (the document carries it).
    appRequire('@fromcode119/react/i18n/framework-locale-packs');
    const frameworkCore = frameworkRequire('@fromcode119/core/client');

    return ThemeSsrRuntime.of(react, reactDomServer.renderToString, frameworkReact, frameworkCore);
  }

  /**
   * A runtime over modules the caller already holds. The Node world resolves them itself (`load`); the
   * native renderer's world (`ProgramWorld`) is handed the ones its translation provides.
   */
  static of(
    react: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    renderToString: (element: unknown) => string,
    frameworkReact: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    frameworkCore: any, // eslint-disable-line @typescript-eslint/no-explicit-any
  ): ThemeSsrRuntime {
    return new ThemeSsrRuntime(react, renderToString, frameworkReact, frameworkCore);
  }

  /**
   * Wrap `tree` in EVERY provider `PluginsProviderInternal.present` publishes in the browser — not just
   * the plugin context.
   *
   * Several of these are read directly rather than through the plugin context: `Slot`/`Override` consume
   * `SlotsContext`/`OverridesContext`, and `ContextHooks.useGlobalSettings()` consumes `SettingsContext`.
   * A missing provider does not throw — the consumer silently gets the context DEFAULT, so the server
   * renders a component's default state and the browser then replaces it with the real one. That is
   * visible as the design changing after load: with `SettingsContext` absent the storefront painted an
   * "add to cart" button on a store whose settings have `allowAddToCart: false`, and dropped it a second
   * later. Keep this list in step with `present()`.
   *
   * `PluginRuntimeContext` is the same class of bug and was missing for the same reason. Every hook-free
   * plugin UI class (`PluginComponent`) declares it as its `contextType` and reads `this.t` off it; the
   * browser mounts it via `PluginRuntimeProvider` inside `RootProvider`, but nothing mounted it here. So
   * server-side `this.context` was undefined and `this.t` fell back to identity, printing RAW KEYS into
   * the HTML — `aria-label="<plugin>.collection.loading"` shipped on every storefront page's first
   * paint. It takes a value shaped like `PluginRuntimeValue`, and its provider is reached through
   * `.context` (a reactor `Context`), not the `.Context` the framework's own context objects expose.
   */
  provide(tree: unknown, values: {
    context: unknown;
    slots: unknown;
    overrides: unknown;
    translation: unknown;
    settings: unknown;
    menuItems: unknown;
    collections: unknown;
    pluginState: unknown;
    pluginRuntime: unknown;
  }): unknown {
    const fc = this.frameworkReact;
    const { createElement } = this.react;
    const wrap = (Context: { Context: { Provider: unknown } }, value: unknown, child: unknown) =>
      createElement(Context.Context.Provider, { value }, child);

    // Innermost, so it sees the same values every other provider publishes. This render is always the
    // storefront, where plugin widgets appear — as `StorefrontRuntimeRoot` says in the browser.
    const withPluginRuntime = createElement(
      fc.PluginRuntimeContext.context.Provider,
      { value: values.pluginRuntime },
      createElement(fc.PluginWidgetHost.Context.Provider, { value: true }, tree),
    );

    return wrap(fc.SlotsContext, values.slots,
      wrap(fc.OverridesContext, values.overrides,
        wrap(fc.TranslationContext, values.translation,
          wrap(fc.PluginStateContext, values.pluginState,
            wrap(fc.CollectionsContext, values.collections,
              wrap(fc.MenuContext, values.menuItems,
                wrap(fc.SettingsContext, values.settings,
                  createElement(fc.PluginContextRegistry.Context.Provider, { value: values.context }, withPluginRuntime))))))));
  }

  /**
   * The framework's own translation packs, from the SAME framework instance the page renders with. The
   * browser registers these through the bridge when their modules evaluate; the server has no bridge
   * install at that moment, so without this its markup painted raw `account.*` keys and the first
   * client render (already Bulgarian) failed hydration.
   */
  frameworkTranslationPacks(): Record<string, Record<string, unknown>> {
    return this.frameworkReact.FrameworkTranslations.packs();
  }

  /**
   * Wrap a warmed (resolved) override exactly as `ThemeOverrideRegistrar.withSuspense` wraps the
   * `React.lazy` a theme registers in the browser — the RUNTIME copy of the registrar, so the wrapper is
   * built with the same React the theme bundle renders with. Resolving a lazy override server-side is what
   * makes the block render at all; re-wrapping it is what makes the server emit the same `<!--$-->`
   * boundary the client tree has, so `hydrateRoot` adopts the block instead of re-rendering it.
   */
  wrapOverride(component: unknown): unknown {
    return this.frameworkReact.ThemeOverrideRegistrar.withSuspense(component);
  }

  private static installResolveHook(frameworkRequire: NodeRequire): void {
    if (ThemeSsrRuntime.hooksInstalled) return;
    ThemeSsrRuntime.hooksInstalled = true;

    // Both mounted extension roots: a theme and a plugin each ship their own node_modules, and either
    // one's React would be a second instance.
    const prefixes = [ThemeSsrRuntime.themesDir(), ThemeSsrRuntime.pluginsDir()]
      .filter(Boolean)
      .map((dir) => pathToFileURL(`${dir.replace(/\/+$/, '')}/`).href);
    if (!prefixes.length) return;

    const reactSpecifier = /^(react|react-dom|scheduler)(\/.*)?$/;
    const barrelImports = new ThemeSsrBarrelImports();

    (NodeModule as unknown as INodeModuleHooks).registerHooks({
      // An extension's bundle names the few exports it uses from a barrel package; load only those.
      load(url, context, nextLoad) {
        const loaded = nextLoad(url, context);
        if (loaded.format !== 'module' || loaded.source == null || !prefixes.some((prefix) => url.startsWith(prefix))) return loaded;
        const source = typeof loaded.source === 'string' ? loaded.source : Buffer.from(loaded.source as ArrayBuffer).toString('utf8');
        const trimmed = barrelImports.rewrite(source, url);
        return trimmed === source ? loaded : { ...loaded, source: trimmed };
      },
      resolve(specifier, context, nextResolve) {
        const parentUrl = String(context.parentURL || '');
        const fromExtension = prefixes.some((prefix) => parentUrl.startsWith(prefix));
        if (reactSpecifier.test(specifier) && fromExtension) {
          return { url: pathToFileURL(frameworkRequire.resolve(specifier)).href, shortCircuit: true };
        }
        const resolved = nextResolve(specifier, context);
        if (!fromExtension) return resolved;
        // One module graph per generation — see `ThemeSsrModuleUrl`.
        return { ...resolved, url: ThemeSsrModuleUrl.carryCacheBuster(specifier, resolved.url, parentUrl) };
      },
    });
  }
}
