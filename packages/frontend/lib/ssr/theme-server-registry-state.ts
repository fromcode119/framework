import { FrontendI18nService } from '@fromcode119/react/context/frontend-i18n-service';
import { ServerSlotEntry } from '@/lib/ssr/server-slot-entry';
import { IPlacedTransformer } from '@/lib/ssr/interfaces/placed-transformer.interface';
import { IPlacedValue } from '@/lib/ssr/interfaces/placed-value.interface';

/**
 * One generation of server-side registrations — everything a set of theme/plugin SSR bundles registered
 * when they were imported.
 *
 * It is a separate object from {@link ThemeServerRegistry} so a theme or plugin update can build a
 * COMPLETE replacement in the background and be swapped in atomically. The alternative — clearing the
 * maps in place and re-importing — leaves every request that lands mid-rebuild rendering against a
 * half-registered world: a page with no footer, or no block flow at all. Empty pages are exactly the
 * failure this whole version-aware path exists to end, so a generation is never published half-built.
 *
 * The reducers mirror `ContextProviderSlotRegistrationHooks` in the browser exactly — slots are an array
 * sorted by ascending priority, an override is a single entry where the highest priority wins. A
 * divergence here shows up as markup that changes when the browser bundles take over.
 *
 * Every registration is PLACED: it carries the rank of the bundle that made it (the theme 0, each plugin its
 * place in the generation's plugin order, see {@link enter}) and a sequence number. Wherever the browser's
 * reducers break a tie by registration order, these break it here. That is what lets a world load a plugin
 * only when a page needs it ({@link absorb}) and still hold exactly what loading every plugin in order would.
 */
export class ThemeServerRegistryState {
  /** Shared by every state of the process, so registrations made into a later delta sort after earlier ones. */
  private static sequence = 0;

  private readonly themes = new Map<string, Record<string, unknown>>();

  private readonly translations: IPlacedValue<Record<string, unknown>>[] = [];

  /** The THEME's copy, kept apart from the plugin payloads above so it can be merged as a later layer. */
  private readonly themeTranslations: IPlacedValue<Record<string, unknown>>[] = [];

  /** The rank registrations arriving now are placed at: the bundle being loaded. */
  private rank = 0;

  private readonly slots = new Map<string, ServerSlotEntry[]>();

  private readonly overrides = new Map<string, ServerSlotEntry>();

  /**
   * Content transformers by name — the server twin of `RenderableContentTransformerRegistry`, applied the
   * same way (ascending priority, each fed the previous result). Dropping them made every page a
   * transformer reshapes render one tree on the server and another in the browser: the product page's
   * "No product selected." against the product itself, a hydration mismatch, and the whole page rebuilt.
   */
  private readonly contentTransformers = new Map<string, IPlacedTransformer>();

  /** Plugin API clients, keyed `namespace:slug` — what `ContextHooks.usePluginsNamespace` resolves. */
  private readonly pluginApis = new Map<string, IPlacedValue<unknown>>();

  private warmed = false;

  /** Registrations from now on come from the bundle at `rank` (0 the theme, then each plugin by its place). */
  enter(rank: number): void {
    this.rank = rank;
  }

  registerTheme(slug: string, payload: Record<string, unknown>): void {
    const themeSlug = String(slug || '');
    this.themes.set(themeSlug, payload || {});
    // A theme declares its slot overrides as a map on this payload (`ThemeConfig.overrides`), and the
    // BROWSER's registerTheme expands that map into registerOverride calls. Storing the payload alone
    // meant none of them existed server-side: every `<Override>` fell back to the framework default in
    // the SSR html and only became the theme's after the browser booted — a guaranteed swap on first
    // paint for the 404 page, the account skeleton and anything else registered this way.
    this.registerThemeOverrides(themeSlug, (payload || {}).overrides);
  }

  /**
   * `layer` routes the payload to the same bucket the browser provider would pick. Dropping it here —
   * folding a theme's copy in with the plugin payloads — would make the server resolve a collision the
   * opposite way from the client, which reads as text changing between the server paint and hydration.
   */
  registerTranslations(payload: Record<string, unknown>, layer?: string): void {
    if (!payload) return;
    const bucket = layer === FrontendI18nService.THEME_LAYER ? this.themeTranslations : this.translations;
    ThemeServerRegistryState.insertPlaced(bucket, { value: payload, rank: this.rank, sequence: ThemeServerRegistryState.next() });
  }

  /**
   * As the browser's map: the LAST registration of a name is the one applied, in the place its FIRST
   * registration took — so both ends are kept, and compared by rank rather than by arrival.
   */
  registerContentTransformer(name: string, transform: (content: unknown, currentContent: unknown) => unknown, priority?: number): void {
    const key = String(name || '').trim();
    if (!key) return;
    const at = { rank: this.rank, sequence: ThemeServerRegistryState.next() };
    this.placeTransformer(key, { priority: Number.isFinite(priority) ? Number(priority) : 10, transform, first: at, last: at });
  }

  transformContent(content: unknown, currentContent: unknown): unknown {
    let next = currentContent;
    const ordered = [...this.contentTransformers.values()]
      .sort((left, right) => left.priority - right.priority || ThemeServerRegistryState.compare(left.first, right.first));
    for (const entry of ordered) {
      const transformed = entry.transform(content, next);
      if (transformed !== undefined) next = transformed;
    }
    return next;
  }

  registerPluginApi(namespace: string, slug: string, client: unknown): void {
    this.placeApi(ThemeServerRegistryState.pluginApiKey(namespace, slug), { value: client, rank: this.rank, sequence: ThemeServerRegistryState.next() });
  }

  addSlot(name: string, entry: ServerSlotEntry): void {
    if (!entry.isRenderable) return;
    this.placeSlot(String(name || ''), entry.placed(this.rank, ThemeServerRegistryState.next()));
  }

  addOverride(name: string, entry: ServerSlotEntry): void {
    if (!entry.isRenderable) return;
    this.placeOverride(String(name || ''), entry.placed(this.rank, ThemeServerRegistryState.next()));
  }

  /**
   * Take in everything `delta` registered — the bundles a world loaded after it was published — as if they
   * had been loaded with the rest. Each registration keeps the rank it was placed at, and every rule below
   * orders by rank, so the result is the same whichever order the bundles arrived in. `delta` must be warmed
   * first: this state was warmed when it was published and is never warmed again.
   */
  absorb(delta: ThemeServerRegistryState): void {
    for (const [slug, payload] of delta.themes) this.themes.set(slug, payload);
    for (const placed of delta.translations) ThemeServerRegistryState.insertPlaced(this.translations, placed);
    for (const placed of delta.themeTranslations) ThemeServerRegistryState.insertPlaced(this.themeTranslations, placed);
    for (const [name, entries] of delta.slots) for (const entry of entries) this.placeSlot(name, entry);
    for (const [name, entry] of delta.overrides) this.placeOverride(name, entry);
    for (const [name, transformer] of delta.contentTransformers) this.placeTransformer(name, transformer);
    for (const [key, placed] of delta.pluginApis) this.placeApi(key, placed);
  }

  /**
   * The names this state holds by kind, for an index of what one bundle provides: renderable slots and
   * overrides, plugin API keys, the top-level keys of its translations, and whether it registered anything
   * every page goes through (a content transformer, a theme).
   */
  provisions(): { slots: string[]; overrides: string[]; apis: string[]; translations: string[]; everyPage: boolean } {
    const roots = new Set<string>();
    for (const { value } of [...this.translations, ...this.themeTranslations]) {
      const dictionaries = FrontendI18nService.isLocaleMap(value) ? Object.values(value) : [value];
      for (const dictionary of dictionaries) {
        if (dictionary && typeof dictionary === 'object') for (const key of Object.keys(dictionary)) roots.add(key);
      }
    }
    return {
      slots: [...this.slots.keys()],
      overrides: [...this.overrides.keys()],
      apis: [...this.pluginApis.keys()],
      translations: [...roots],
      everyPage: this.contentTransformers.size > 0 || this.themes.size > 0,
    };
  }

  /** Slots as the browser keeps them: ascending priority, ties in load order; one entry per component. */
  private placeSlot(key: string, entry: ServerSlotEntry): void {
    const existing = this.slots.get(key) ?? [];
    const same = existing.find((item) => item.component === entry.component);
    if (same && same.precedes(entry)) return;
    const kept = same ? existing.filter((item) => item !== same) : existing;
    this.slots.set(key, [...kept, entry].sort((a, b) => a.priority - b.priority || ThemeServerRegistryState.compare(a, b)));
  }

  /** One override per name: the highest priority, and among equals the first in load order. */
  private placeOverride(key: string, entry: ServerSlotEntry): void {
    const existing = this.overrides.get(key);
    if (existing && (existing.priority > entry.priority || (existing.priority === entry.priority && existing.precedes(entry)))) return;
    this.overrides.set(key, entry);
  }

  private placeTransformer(key: string, transformer: IPlacedTransformer): void {
    const existing = this.contentTransformers.get(key);
    if (!existing) {
      this.contentTransformers.set(key, transformer);
      return;
    }
    const later = ThemeServerRegistryState.compare(transformer.last, existing.last) > 0 ? transformer : existing;
    const first = ThemeServerRegistryState.compare(transformer.first, existing.first) < 0 ? transformer.first : existing.first;
    this.contentTransformers.set(key, { ...later, first });
  }

  /** The last registration of a key wins, as in the browser's map — the last in load order. */
  private placeApi(key: string, placed: IPlacedValue<unknown>): void {
    const existing = this.pluginApis.get(key);
    if (existing && ThemeServerRegistryState.compare(existing, placed) > 0) return;
    this.pluginApis.set(key, placed);
  }

  private static insertPlaced<T>(bucket: IPlacedValue<T>[], placed: IPlacedValue<T>): void {
    bucket.push(placed);
    bucket.sort((a, b) => ThemeServerRegistryState.compare(a, b));
  }

  private static compare(left: { rank: number; sequence: number }, right: { rank: number; sequence: number }): number {
    return left.rank - right.rank || left.sequence - right.sequence;
  }

  private static next(): number {
    ThemeServerRegistryState.sequence += 1;
    return ThemeServerRegistryState.sequence;
  }

  /**
   * Replace every lazily-registered override with its resolved component, re-wrapped by `wrap`.
   *
   * `ThemeOverrideRegistrar` registers block renderers as `React.lazy` wrapped in a Suspense boundary,
   * which a synchronous server render emits as the FALLBACK — for the home page that means the hero, the
   * LCP element, never appears. Awaiting the raw loaders once per generation (they are the theme's own
   * renderer modules) is what makes the block flow render for real. `wrap` puts the resolved component
   * back inside exactly the boundary the browser registration has (`ThemeSsrRuntime.wrapOverride`), so
   * the server's `<!--$-->` markers sit where the client tree's Suspense is and hydration adopts the
   * block in place. A loader that fails leaves its lazy entry in place, so that one block degrades to the
   * client render instead of taking the page down.
   */
  async warmOverrides(wrap: (component: unknown) => unknown): Promise<void> {
    if (this.warmed) return;
    this.warmed = true;

    await Promise.all(
      [...this.overrides.entries()].map(async ([name, entry]) => {
        const resolved = await entry.resolve(wrap);
        if (resolved !== entry) this.overrides.set(name, resolved);
      }),
    );
  }

  /** The `{ layouts, styleVariants, overrides }` a theme registered, or null if it never registered. */
  payloadFor(slug: string): Record<string, unknown> | null {
    return this.themes.get(String(slug || '')) ?? null;
  }

  /** Layout components by name (`DefaultLayout`, …) — the server equivalent of `context.themeLayouts`. */
  layoutsFor(slug: string): Record<string, unknown> {
    return (this.payloadFor(slug)?.layouts as Record<string, unknown>) ?? {};
  }

  /** Style variants the theme registered — `PageStyleProvider` reads them to resolve a page's palette. */
  styleVariantsFor(slug: string): Record<string, unknown> {
    return (this.payloadFor(slug)?.styleVariants as Record<string, unknown>) ?? {};
  }

  /** Slot components by slot name, in the shape `SlotsContext` publishes. */
  slotMap(): Record<string, unknown[]> {
    const map: Record<string, unknown[]> = {};
    for (const [name, entries] of this.slots) map[name] = entries.map((entry) => entry.toSlotComponent());
    return map;
  }

  /** Overrides by name, in the shape `OverridesContext` publishes. */
  overrideMap(): Record<string, unknown> {
    const map: Record<string, unknown> = {};
    for (const [name, entry] of this.overrides) map[name] = entry.toSlotComponent();
    return map;
  }

  /** Every `registerTranslations` payload captured so far, in registration order. */
  translationPayloads(): Record<string, unknown>[] {
    return this.translations.map((placed) => placed.value);
  }

  /** Every `registerTranslations(…, 'theme')` payload — merged after the plugin ones. */
  themeTranslationPayloads(): Record<string, unknown>[] {
    return this.themeTranslations.map((placed) => placed.value);
  }

  /** The client a plugin registered, or undefined — the shape `getPluginApi` publishes. */
  pluginApi(namespace: string, slug: string): unknown {
    return this.pluginApis.get(ThemeServerRegistryState.pluginApiKey(namespace, slug))?.value;
  }

  /** Slugs registered so far. Diagnostic — a theme that failed to import simply will not appear. */
  registeredSlugs(): string[] {
    return [...this.themes.keys()];
  }

  /** The same expansion the browser does: `{ 'slot.name': Component }` (or an array) → registered overrides. */
  private registerThemeOverrides(slug: string, overrides: unknown): void {
    if (!overrides) return;
    if (Array.isArray(overrides)) {
      for (const entry of overrides as Array<{ name?: string; component?: unknown; priority?: number }>) {
        if (entry?.name && entry?.component) {
          this.addOverride(entry.name, new ServerSlotEntry(entry.component, slug, entry.priority ?? 10));
        }
      }
      return;
    }
    for (const [name, component] of Object.entries(overrides as Record<string, unknown>)) {
      if (name && component) this.addOverride(name, new ServerSlotEntry(component, slug, 10));
    }
  }

  private static pluginApiKey(namespace: string, slug: string): string {
    return `${String(namespace || '')}:${String(slug || '')}`;
  }
}
