/**
 * What a file source is handed when the account panel asks it to load.
 *
 * Mirrors the `account.overview.stats` context deliberately: a plugin contributing files and a plugin
 * contributing stat cards should not have to learn two different shapes. `namespace` is the one that
 * matters — a plugin reaches its OWN API through it, which is why the framework can render domain
 * files without naming a single plugin.
 */
export interface IAccountFileSourceContext {
  /** Resolve a plugin namespace, e.g. `context.namespace('<vendor>').<slug>`. */
  namespace: (namespace: string) => any;
  /** A record that came inside the page, by its page-prefetch key; null when the page came without it. */
  record: <T = any>(key: string) => T | null; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** `timeZone` for the dates of `readFiles`: the page's first draw must read the same on the server and in the browser. */
  timeZone?: string;
  /** The plugin runtime api, for framework-owned requests. */
  api: unknown;
  /** The framework/plugin translator. Every user-facing string a source emits goes through it. */
  t: (key: string, vars?: Record<string, unknown>) => string;
}
