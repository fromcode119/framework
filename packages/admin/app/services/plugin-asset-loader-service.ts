import { AdminConstants } from '@/lib/constants/admin.constants';
import { RuntimeImportMapReadiness } from '@fromcode119/core/client';
import { IAdminPluginMetadata } from '@/app/interfaces/admin-plugin-metadata.interface';
import { PluginEntryImporter } from '@/app/services/plugin-entry-importer';
import { PluginEntrySettlement } from '@/app/services/plugin-entry-settlement';
import { IPluginAssetLoaderCallbacks } from '@/app/services/interfaces/plugin-asset-loader-callbacks.interface';
import { IPluginAssetLoaderContext } from '@/app/services/interfaces/plugin-asset-loader-context.interface';

/**
 * Applies plugin admin metadata to the running document: replaces/registers collections,
 * injects modulepreload + stylesheet links, and fires the dynamic imports that register
 * plugin slot components. Mirrors the imperative logic that previously lived inline in
 * the PluginLoader effect — kept byte-for-byte equivalent.
 */
export class PluginAssetLoaderService {
  private static loadedPluginEntryUrls = new Set<string>();
  /** Entry address of each extension the last metadata named, and how often one that had left came back. */
  private static namedEntries = new Map<string, string>();
  private static returns = new Map<string, number>();
  private static loadedPluginCssUrls = new Set<string>();
  private static entrySettlements = new Map<string, PluginEntrySettlement>();
  private static readonly importer = new PluginEntryImporter(
    (url) => import(/* webpackIgnore: true */ url),
    (url) => fetch(url, { cache: 'no-store', credentials: 'include' }).then((answer) => answer.ok || answer.status === 404, () => false),
  );

  /**
   * Whether a plugin's admin UI has run and named every screen it brings (or failed to). Until then a
   * route with no screen registered is not a route without one: the answer has not arrived yet.
   */
  static isSettled(plugin: IAdminPluginMetadata | undefined): boolean {
    return !plugin?.ui?.entryUrl || PluginAssetLoaderService.settlementOf(plugin.ui.entryUrl).done;
  }

  static whenSettled(plugin: IAdminPluginMetadata | undefined): Promise<void> {
    return plugin?.ui?.entryUrl ? PluginAssetLoaderService.settlementOf(plugin.ui.entryUrl).promise : Promise.resolve();
  }

  /** Whether every admin UI this page asked for has run: only then is what none of them registered missing. */
  static areAllSettled(): boolean {
    return PluginAssetLoaderService.entrySettlements.size > 0
      && [...PluginAssetLoaderService.entrySettlements.values()].every((settlement) => settlement.done);
  }

  static async whenAllSettled(): Promise<void> {
    await Promise.all([...PluginAssetLoaderService.entrySettlements.values()].map((settlement) => settlement.promise));
  }

  private static settlementOf(entryUrl: string): PluginEntrySettlement {
    let settlement = PluginAssetLoaderService.entrySettlements.get(entryUrl);
    if (!settlement) {
      settlement = new PluginEntrySettlement();
      PluginAssetLoaderService.entrySettlements.set(entryUrl, settlement);
    }
    return settlement;
  }

  static apply(ctx: IPluginAssetLoaderContext): void {
    const { plugins, refreshVersion, callbacks } = ctx;
    if (!Array.isArray(plugins)) return;

    void refreshVersion;
    PluginAssetLoaderService.forgetEntriesOfGonePlugins(plugins);
    PluginAssetLoaderService.applyCollections(plugins, callbacks);
    PluginAssetLoaderService.injectAssetLinks(plugins);
    PluginAssetLoaderService.loadEntriesOnceMapped(plugins, callbacks);
  }

  /**
   * An extension switched off loses what its bundle registered. A bundle registers when it is evaluated
   * and a browser evaluates an address once, so one switched on again is imported under a new address.
   */
  private static forgetEntriesOfGonePlugins(plugins: IAdminPluginMetadata[]): void {
    const named = new Map(plugins.flatMap((plugin): Array<[string, string]> =>
      plugin?.ui?.entryUrl ? [[plugin.slug, `${AdminConstants.API_BASE_URL}${plugin.ui.entryUrl}`]] : []));
    for (const [slug, src] of PluginAssetLoaderService.namedEntries) {
      if (named.has(slug)) continue;
      PluginAssetLoaderService.loadedPluginEntryUrls.delete(src);
      PluginAssetLoaderService.returns.set(src, (PluginAssetLoaderService.returns.get(src) ?? 0) + 1);
    }
    PluginAssetLoaderService.namedEntries = named;
  }

  private static addressOf(src: string): string {
    const returned = PluginAssetLoaderService.returns.get(src);
    return returned ? `${src}${src.includes('?') ? '&' : '?'}back=${returned}` : src;
  }

  /**
   * Load ONE plugin's admin UI — for the page that administers that plugin.
   *
   * WHY THIS EXISTS: `apply` above is driven by the admin metadata, which is filtered by
   * `PluginTenantAccess.isVisibleForCurrentTenant`. That filter is right for the menu and the
   * collections (an operator must not see entries for plugins this customer does not run, which
   * would 403 on click), but it leaves a plugin's OWN settings page unable to load its OWN UI:
   *
   *   - platform scope has no tenant, so the filter returns nothing at all;
   *   - site scope returns only the plugins that site enables.
   *
   * A plugin is administered in PLATFORM scope, so there was no scope in which a custom settings
   * field component could ever register. Measured 2026-09-14: platform scope returned 0 plugins and
   * site scope returned 1, while 14 were active.
   *
   * This loads the one plugin being administered and nothing else, so the tenant filter keeps doing
   * its job everywhere it should. It grants no data access — the bundle is a static asset already
   * served by an authenticated route; what it changes is only whether the admin bothers to fetch it.
   */
  static applyOne(plugin: IAdminPluginMetadata, callbacks: IPluginAssetLoaderCallbacks): void {
    if (!plugin?.ui?.entryUrl) return;
    PluginAssetLoaderService.injectAssetLinks([plugin]);
    PluginAssetLoaderService.loadEntriesOnceMapped([plugin], callbacks);
  }

  /**
   * A plugin entry imports bare specifiers only the runtime import map resolves, and a module the
   * browser has PARSED before the map exists keeps its resolution failure for the whole document — a
   * `modulepreload` that lands first poisons the later import. So the entries are preloaded and
   * imported only once the map is published.
   */
  private static loadEntriesOnceMapped(plugins: IAdminPluginMetadata[], callbacks: IPluginAssetLoaderCallbacks): void {
    void RuntimeImportMapReadiness.whenPublished().then(() => {
      PluginAssetLoaderService.preloadEntries(plugins);
      PluginAssetLoaderService.importEntries(plugins, callbacks);
    });
  }

  private static preloadEntries(plugins: IAdminPluginMetadata[]): void {
    for (const plugin of plugins) {
      const entryUrl = plugin.ui?.entryUrl;
      if (!entryUrl) continue;
      const src = `${AdminConstants.API_BASE_URL}${entryUrl}`;
      if (PluginAssetLoaderService.loadedPluginEntryUrls.has(src)) continue;
      document.querySelectorAll(`link[rel="modulepreload"][data-plugin="${plugin.slug}"]`).forEach(el => el.remove());
      const link = document.createElement('link');
      link.rel = 'modulepreload';
      link.href = PluginAssetLoaderService.addressOf(src);
      link.setAttribute('data-plugin', plugin.slug);
      document.head.appendChild(link);
    }
  }

  private static applyCollections(plugins: IAdminPluginMetadata[], callbacks: IPluginAssetLoaderCallbacks): void {
    const hasCompleteCollectionMetadata = plugins.every((plugin) =>
      plugin?.admin && Array.isArray(plugin.admin.collections)
    );
    const nextCollections = plugins.flatMap((plugin) =>
      Array.isArray(plugin?.admin?.collections)
        ? plugin.admin!.collections!.map((collection: any) => ({
            ...collection,
            pluginSlug: collection?.pluginSlug || plugin.slug,
          }))
        : []
    );

    if (typeof callbacks.replaceCollections === 'function' && hasCompleteCollectionMetadata) {
      callbacks.replaceCollections(nextCollections);
    } else if (!hasCompleteCollectionMetadata) {
      console.warn('[Admin] Skipping collection replacement because plugin metadata is incomplete.');
    } else {
      for (const collection of nextCollections) {
        callbacks.registerCollection(collection);
      }
    }
  }

  private static injectAssetLinks(plugins: IAdminPluginMetadata[]): void {
    // Pass 1: add the CSS links before any dynamic import (the entry preloads wait for the import map).
    // The entryUrl/cssUrl already carry their own `?v=<mtime>` cache-buster from
    // admin-metadata-service, so we do NOT append the volatile refreshVersion — doing
    // so changed the URL on every refresh tick and re-imported an unchanged bundle,
    // re-registering slots and remounting the plugin page (a visible flash).
    for (const plugin of plugins) {
      if (plugin.ui?.cssUrls) {
        plugin.ui.cssUrls.forEach((cssUrl, index) => {
          const href = `${AdminConstants.API_BASE_URL}${cssUrl}`;
          console.debug(`[Admin] Loading plugin CSS from: ${href}`);
          if (!PluginAssetLoaderService.loadedPluginCssUrls.has(href)) {
            PluginAssetLoaderService.loadedPluginCssUrls.add(href);
            document.querySelectorAll(`link[rel="stylesheet"][data-plugin="${plugin.slug}"][data-index="${index}"]`).forEach(el => el.remove());
            const link = document.createElement('link');
            link.rel = 'stylesheet';
            link.href = href;
            link.setAttribute('data-plugin', plugin.slug);
            link.setAttribute('data-index', index.toString());
            // PREPEND, never append. A plugin's stylesheet carries the Tailwind utilities its own
            // components use, and the admin uses many of the same ones. Appended, a plugin's plain
            // `.flex-col` is the LAST declaration in the document and so beats the admin's
            // `@media(min-width:1024px){.lg\:flex-row}` — equal specificity, later wins — and the
            // admin shell collapses to a single column with the sidebar overlaying the page.
            // Prepending puts every plugin sheet ahead of the admin's own, so the admin wins each
            // tie for the chrome it owns while a plugin's UNIQUE classes still apply, since nothing
            // else declares them. Same rule the storefront already follows for plugin default CSS.
            PluginAssetLoaderService.prependStylesheet(link);
          }
        });
      }
    }
  }

  /**
   * Put a plugin stylesheet ahead of the admin's own, and after any plugin sheet already placed.
   *
   * Inserting before `head.firstChild` would reverse the plugins relative to each other on every
   * load; keeping them in arrival order means two plugins that declare the same class resolve the
   * same way every time rather than by whichever happened to be injected last.
   */
  private static prependStylesheet(link: HTMLLinkElement): void {
    const placed = document.head.querySelectorAll('link[rel="stylesheet"][data-plugin]');
    const last = placed[placed.length - 1];
    if (last) {
      last.after(link);
      return;
    }
    document.head.prepend(link);
  }

  private static importEntries(plugins: IAdminPluginMetadata[], callbacks: IPluginAssetLoaderCallbacks): void {
    // Pass 2: fire all dynamic imports concurrently. Dedupe on the entryUrl (already
    // mtime-versioned) so a bundle is imported at most once per session — a genuine
    // update yields a new entryUrl (new mtime) and re-imports correctly.
    for (const plugin of plugins) {
      const entryUrl = plugin.ui?.entryUrl;
      if (!entryUrl) continue;
      const src = `${AdminConstants.API_BASE_URL}${entryUrl}`;
      if (PluginAssetLoaderService.loadedPluginEntryUrls.has(src)) continue;
      PluginAssetLoaderService.loadedPluginEntryUrls.add(src);

      PluginAssetLoaderService.importer.import(PluginAssetLoaderService.addressOf(src)).then(module => {
        if (module.init) module.init();
        if (module.slots) {
          Object.entries(module.slots).forEach(([slotName, config]: [string, any]) => {
            const component = typeof config === 'function' ? config : config.component;
            const priority = config.priority || 0;
            callbacks.registerSlotComponent(slotName, component, plugin.slug, priority);
          });
        }
        PluginAssetLoaderService.settlementOf(entryUrl).settle();
      }).catch(err => {
        console.warn(`[Admin] Failed to dynamic import plugin ${plugin.slug}:`, err);
        PluginAssetLoaderService.settlementOf(entryUrl).settle();
      });
    }
  }
}
