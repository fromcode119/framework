import path from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/**
 * Makes a server bundle read each `i18n/<locale>.json` from disk only when something reads that language.
 *
 * Vite turns a JSON import into an object literal, so a bundle with 43 languages builds all 43 object trees
 * the moment it is imported — and a render host imports every bundle of its site, then renders in one
 * language. Measured on a production host: one plugin's dictionaries were 681 KB of JSON and 3.9 MB of live
 * heap, held for the life of the process for languages no request used. A literal inside a function does not
 * help (V8 still materialises its constants when it compiles the function), and a string of the text sits in
 * the heap twice — as source and as value — so the dictionaries leave the bundle altogether.
 *
 * Each one is written next to `entry.mjs` as `i18n/<file>.json`, and the bundle gets a `Proxy` that reads it
 * synchronously on first use. Everything that reads a dictionary (`Object.keys`, `Object.entries`, spread,
 * property access) goes through the proxy and gets the real data; a language nobody reads is never opened.
 * The registry's own shape is untouched, so a bundle built with this and one built without it register
 * identically. The files are part of the bundle's directory, which ships and is checksummed as a whole.
 */
export class PluginUiLazyJsonPlugin {
  private static readonly RUNTIME = '\0fromcode-lazy-json-runtime';
  private static readonly PREFIX = '\0fromcode-lazy-json:';
  /** The id must not END in `.json`: Vite's own JSON plugin claims any such id and would try to parse our module as JSON. */
  private static readonly SUFFIX = '.mjs';
  private static readonly DICTIONARY = /[\\/]i18n[\\/][^\\/]+\.json$/;
  private static readonly ASSET_DIR = 'i18n';

  private static readonly RUNTIME_SOURCE = `
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
export function lazyJson(url) {
  let value;
  const read = () => (value ??= JSON.parse(readFileSync(new URL(url, import.meta.url), 'utf8')));
  return new Proxy({}, {
    get: (_, key) => Reflect.get(read(), key),
    has: (_, key) => Reflect.has(read(), key),
    ownKeys: () => Reflect.ownKeys(read()),
    getOwnPropertyDescriptor: (_, key) => {
      const found = Reflect.getOwnPropertyDescriptor(read(), key);
      return found ? { ...found, configurable: true } : undefined;
    },
  });
}
`;

  static create(): Plugin {
    const names = new Map<string, string>();
    const sources = new Map<string, string>();
    return {
      name: 'fromcode-lazy-json',
      enforce: 'pre',
      buildStart() {
        names.clear();
        sources.clear();
      },
      // Written here rather than emitted: Vite drops emitted assets from an SSR build unless `ssrEmitAssets`
      // is on, and turning that on would change what every other asset in the bundle does.
      writeBundle(options: { dir?: string }) {
        if (!options.dir || sources.size === 0) return;
        mkdirSync(path.join(options.dir, PluginUiLazyJsonPlugin.ASSET_DIR), { recursive: true });
        for (const [name, source] of sources) writeFileSync(path.join(options.dir, PluginUiLazyJsonPlugin.ASSET_DIR, name), source);
      },
      async resolveId(this: any, source: string, importer: string | undefined, options: Record<string, unknown>) {
        if (source === PluginUiLazyJsonPlugin.RUNTIME) return source;
        if (!importer || !source.split('?')[0].endsWith('.json') || source.includes('?')) return null;
        // Through the other resolvers first, so an aliased import (`@plugin/src/ui/i18n/bg.json`) is caught too,
        // not only a relative one — a plugin that imports its own dictionaries by alias would otherwise keep them.
        const resolved = await this.resolve(source, importer, { ...options, skipSelf: true });
        const file = resolved && !resolved.external ? String(resolved.id) : '';
        return file && !file.includes('?') && PluginUiLazyJsonPlugin.DICTIONARY.test(file)
          ? `${PluginUiLazyJsonPlugin.PREFIX}${file}${PluginUiLazyJsonPlugin.SUFFIX}`
          : null;
      },
      load(id: string) {
        if (id === PluginUiLazyJsonPlugin.RUNTIME) return PluginUiLazyJsonPlugin.RUNTIME_SOURCE;
        if (!id.startsWith(PluginUiLazyJsonPlugin.PREFIX)) return null;
        const file = id.slice(PluginUiLazyJsonPlugin.PREFIX.length, -PluginUiLazyJsonPlugin.SUFFIX.length);
        this.addWatchFile(file);
        // Parsed and re-serialised compactly: a malformed dictionary fails the build here, as Vite's own JSON
        // loader would, and the shipped file carries no indentation.
        // Two dictionaries of the same name in different folders must not overwrite each other.
        const name = names.get(file) ?? `${names.size}-${path.basename(file)}`;
        names.set(file, name);
        sources.set(name, JSON.stringify(JSON.parse(readFileSync(file, 'utf8'))));
        const fileName = `${PluginUiLazyJsonPlugin.ASSET_DIR}/${name}`;
        return `import { lazyJson } from ${JSON.stringify(PluginUiLazyJsonPlugin.RUNTIME)};\nexport default lazyJson(${JSON.stringify(`./${fileName}`)});\n`;
      },
    } as Plugin;
  }
}
