import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { ThemeLocation } from './theme-location';
import { ThemeSsrRuntime } from './theme-ssr-runtime';

/**
 * Where each server bundle lives, and a stamp of what is on disk there.
 *
 * The render world is keyed by the theme's and plugins' versions, but a version is a number someone
 * edits: a plugin rebuilt at the SAME version kept its signature, so the storefront went on rendering
 * the previous build. The api papered over that by restarting the whole frontend after every install —
 * a moment with nothing serving the storefront. The stamp is taken from the file the world actually
 * imports (size and mtime, `stat` only), so any rebuild moves the signature, a fresh render world is
 * built beside the old one, and nothing has to restart.
 */
export class ThemeSsrBundles {
  /** What the server bundle is and what it imports at runtime: the parts of a theme a process that draws it reads. */
  static readonly THEME_PARTS = ['ui-ssr', 'node_modules'];

  /** The active theme's server bundle, wherever the theme is (`ThemeLocation`). */
  static themeEntry(theme: ThemeLocation): string {
    return ThemeSsrBundles.entryIn(theme.dir);
  }

  static entryIn(dir: string): string {
    return join(dir, 'ui-ssr', 'entry.mjs');
  }

  static pluginEntry(slug: string): string {
    return ThemeSsrBundles.entryIn(join(ThemeSsrRuntime.pluginsDir(), slug));
  }

  /**
   * Slugs of the plugins that ship a server bundle here, in the order the directory lists them: the order a world
   * loads them in, so each registration is placed by its plugin's rank. A plugin without one renders client-side.
   * `wanted` names the only plugins to look at: a platform holds many more than one site runs, and every page asks.
   */
  static pluginsWithServerBundle(wanted?: ReadonlySet<string>): string[] {
    const pluginsDir = ThemeSsrRuntime.pluginsDir();
    if (!pluginsDir || !existsSync(pluginsDir)) return [];
    return readdirSync(pluginsDir, { withFileTypes: true })
      // A hidden directory is an install in progress (or a leftover), never an installed plugin.
      .filter((item) => item.isDirectory() && !item.name.startsWith('.'))
      .map((item) => item.name)
      .filter((slug) => (!wanted || wanted.has(slug)) && existsSync(ThemeSsrBundles.pluginEntry(slug)));
  }

  /** A short digest of the bundle file, or `''` when it is not on disk — never an invented stamp. */
  static stamp(entry: string): string {
    try {
      const stats = statSync(entry);
      return createHash('sha1').update(`${stats.size}:${Math.round(stats.mtimeMs)}`).digest('hex').slice(0, 8);
    } catch {
      return '';
    }
  }
}
