/**
 * One registered slot component or override, captured server-side.
 *
 * The same record `ContextProviderSlotRegistrationHooks` builds in the browser (`component`,
 * `pluginSlug`, `priority`), plus the raw module `loader` that `ThemeOverrideRegistrar` now passes
 * alongside a lazily-registered override. The loader is what lets the server turn a `React.lazy`
 * registration into a real component before rendering — a synchronous server render emits the Suspense
 * fallback, never the lazy child.
 */
export class ServerSlotEntry {
  readonly component: unknown;

  readonly pluginSlug: string;

  readonly priority: number;

  /**
   * Where the registration sits in the generation's load order: the bundle's rank (the theme 0, each plugin
   * its place in the generation's plugin order) and the registration's sequence within the process. Ties
   * in priority are broken by these, never by WHEN the bundle happened to load, so a plugin loaded on demand
   * lands exactly where loading every plugin up front put it. See `ThemeServerRegistryState.enter`.
   */
  readonly rank: number;

  readonly sequence: number;

  private readonly loader: unknown;

  constructor(component: unknown, pluginSlug?: string, priority?: number, loader?: unknown, rank = 0, sequence = 0) {
    this.component = component;
    this.pluginSlug = String(pluginSlug || 'unknown');
    this.priority = Number(priority) || 0;
    this.loader = loader;
    this.rank = rank;
    this.sequence = sequence;
  }

  /** This registration placed at `rank` / `sequence` in its generation. */
  placed(rank: number, sequence: number): ServerSlotEntry {
    return new ServerSlotEntry(this.component, this.pluginSlug, this.priority, this.loader, rank, sequence);
  }

  /** Whether this registration comes before `other` among equal priorities. */
  precedes(other: ServerSlotEntry): boolean {
    return this.rank !== other.rank ? this.rank < other.rank : this.sequence < other.sequence;
  }

  /**
   * A registration comes from a theme or plugin bundle at runtime, so it is UNTRUSTED input rather than
   * a framework contract — a bad build can register anything. Mirrors `Slot.isValidComponent`.
   */
  get isRenderable(): boolean {
    return typeof this.component === 'function'
      || typeof this.component === 'string'
      || Boolean((this.component as { $$typeof?: unknown } | null)?.$$typeof);
  }

  /** The record shape `SlotsContext` / `OverridesContext` publish. */
  toSlotComponent(): Record<string, unknown> {
    return { component: this.component, pluginSlug: this.pluginSlug, priority: this.priority };
  }

  /**
   * This entry with its lazy component replaced by the loaded one, passed through `wrap` — the SAME
   * Suspense boundary the browser registration carries around its `React.lazy`
   * (`ThemeOverrideRegistrar.withSuspense`), so the server markup and the client tree have the boundary in
   * the same place and `hydrateRoot` adopts the block. Returns `this` when there is no loader, or when
   * loading fails — a renderer that cannot be loaded server-side degrades to the client render of that one
   * block rather than failing the page.
   */
  async resolve(wrap: (component: unknown) => unknown): Promise<ServerSlotEntry> {
    if (!this.loader) return this;
    try {
      const loaded = await (this.loader as () => Promise<{ default?: unknown }>)();
      const component = loaded?.default;
      if (!component) return this;
      return new ServerSlotEntry(wrap(component), this.pluginSlug, this.priority, undefined, this.rank, this.sequence);
    } catch {
      return this;
    }
  }
}
