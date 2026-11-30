import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
// Relative on purpose (same as the sibling Vite config): this file runs under `tsx` outside every app
// alias, and the constants file carries no imports of its own.
// `@fromcode119/core/constants/*` — core's own narrow public export, NOT its private `@core/*` alias
// and NOT the `/client` barrel. This file is loaded by plain Node
// (vite reads the config through a CJS require), which has no TypeScript path mapping — the private
// alias resolves locally and then fails inside the Docker build with
// `Cannot find module '@core/constants/runtime-asset.constants'`. The `/client` barrel is the wrong fix
// too: it drags reactor's decorators into a tsx-run CLI and throws on an undefined descriptor. This
// path reaches ONE import-free file, which is what the constants module was written to be.
import { RuntimeAssetConstants } from '@fromcode119/core/constants/runtime-asset.constants';
import { RuntimeHostModule } from '@fromcode119/core/constants/runtime-host-module.constants';

/**
 * Emits the Lucide icon set as per-icon DATA modules — one tiny ES module per icon holding nothing but
 * that icon's `__iconNode` (`[tag, attrs][]`) — plus the generated list of icon names the browser-side
 * loader (`packages/react/src/icons/lucide-lazy-loader.ts`) enumerates.
 *
 * Why data, not components: the loader used to import lucide's `dynamicIconImports` table (1,914 lazy
 * thunks). Under Next that is 1,914 lazy chunks plus a 177 KB table chunk on every page; in the
 * storefront runtime bundle — a classic IIFE, where Rollup must inline every dynamic import — it was
 * ALL 1,914 icon implementations, +155 KB gzip, on every page. A data module imports nothing (no
 * `react`, no `createLucideIcon`), so it cannot drag in a second React, and the ONE bundled
 * `createLucideIcon` turns it into the component at load time. The name list stays in the bundle
 * (~8 KB gzip) because the import map must be able to enumerate every icon export up front.
 *
 * Output, per target `public/` directory: `<public>/fc-runtime/icons/<lucide-react version>/<kebab>.js`
 * = `export default <json>;`. The version segment is what makes the app's immutable cache rule for
 * `/fc-runtime/*` correct for icons — a lucide upgrade mints new URLs. Every previous version directory
 * is removed first, so only the installed set is ever served.
 *
 * The names file is written into source (`lucide-icon-names.generated.json`): it is bundled by Next and
 * Vite, so it must exist BEFORE those builds run, and a drift test pins it to the installed lucide
 * version so a stale copy fails loudly instead of quietly serving 404s for icons lucide added.
 */
export class LucideIconNodeEmitter {
  /** Table of `kebab -> () => import(icon module)` that lucide ships beside its icons. */
  private static readonly TABLE_MODULE = 'lucide-react/dist/esm/dynamicIconImports.js';

  private static get frontendDir(): string {
    return path.resolve(__dirname, '..');
  }

  /** The installed `lucide-react` version, read from the package the frontend resolves. */
  static get lucideVersion(): string {
    const require = createRequire(path.join(LucideIconNodeEmitter.frontendDir, 'package.json'));
    return String(require('lucide-react/package.json').version);
  }

  /** `<publicDir>/fc-runtime/icons` — the directory holding one sub-directory per lucide version. */
  static iconsDir(publicDir: string): string {
    return path.join(publicDir, RuntimeAssetConstants.SEGMENT, RuntimeAssetConstants.ICONS_SEGMENT);
  }

  /** `<publicDir>/fc-runtime/icons/<version>` for the installed lucide. */
  static versionDir(publicDir: string, version: string): string {
    return path.join(LucideIconNodeEmitter.iconsDir(publicDir), version);
  }

  /** The names file content: the installed version, every kebab icon key in lucide's own order, and the former names. */
  static namesDocument(version: string, names: string[], aliases: Record<string, string>): string {
    return `${JSON.stringify({ lucideReact: version, names, aliases }, null, 2)}\n`;
  }

  /**
   * The keys that are a FORMER name of another icon (`loader-2` → `loader-circle`). Lucide's server render stamps the
   * current key on the svg whichever name was imported, so the browser has to load and draw the current one too.
   * `icons` holds each key with the display name of the component lucide ships for it.
   */
  static aliases(icons: ReadonlyArray<{ kebab: string; displayName: string }>): Record<string, string> {
    const byPascal = new Map(icons.map(({ kebab }) => [LucideIconNodeEmitter.pascalCase(kebab), kebab]));
    const out: Record<string, string> = {};
    for (const { kebab, displayName } of icons) {
      const current = byPascal.get(displayName);
      if (!current) throw new Error(`lucide icon "${kebab}" draws "${displayName}", which no icon key spells`);
      if (current !== kebab) out[kebab] = current;
    }
    return out;
  }

  private static pascalCase(kebab: string): string {
    return kebab.split('-').map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1)).join('');
  }

  /** One data module: the icon node as JSON, nothing else. */
  static iconModule(iconNode: unknown): string {
    return `export default ${JSON.stringify(iconNode)};\n`;
  }

  /**
   * Every public export name of `lucide-react`'s icon surface for these kebab keys, in the same forms
   * `LucideLazyLoader.iconNames()` reconstructs in the browser: `ChevronDown`, `ChevronDownIcon`,
   * `LucideChevronDown`. A test pins the two to the same set.
   */
  static exportNames(kebabs: readonly string[]): string[] {
    // A Set, like the loader's Map: two keys that spell the same PascalCase name are ONE export, and a
    // module that exported it twice would not parse.
    const names = new Set<string>();
    for (const kebab of kebabs) {
      const pascal = LucideIconNodeEmitter.pascalCase(kebab);
      names.add(pascal);
      names.add(`${pascal}Icon`);
      names.add(`Lucide${pascal}`);
    }
    return [...names].filter((name) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name));
  }

  /**
   * The static `lucide-react` namespace module the import map points at: one named export per icon,
   * each read from the runtime registry's lazy Lucide proxy.
   *
   * It used to be built in the browser on every page load, as a `data:` URL in the import map: every
   * one of the 5,730 names enumerated through the proxy (which made a component for each), joined and
   * URL-encoded into a 400 KB string, inside the runtime's boot task. That was most of a 100 ms long
   * task on a throttled phone, and three quarters of the import map. The list only changes with the
   * installed lucide, so it is written here once per version and served as an immutable asset.
   */
  static namespaceModule(kebabs: readonly string[]): string {
    const lines = LucideIconNodeEmitter.exportNames(kebabs).map((name) => `export const ${name} = __fcLucide.${name};`);
    return [RuntimeHostModule.IMPORT, `const __fcLucide = ${RuntimeHostModule.expr('lucide-react')};`, ...lines, 'export default __fcLucide;', ''].join('\n');
  }

  /** Every `[kebab, iconNode, displayName]`, by importing each icon module lucide ships and reading its `__iconNode`. */
  static async collect(): Promise<Array<[string, unknown, string]>> {
    const table = (await import(LucideIconNodeEmitter.TABLE_MODULE)).default as Record<string, () => Promise<{ __iconNode?: unknown; default?: { displayName?: string } }>>;
    const out: Array<[string, unknown, string]> = [];
    for (const [kebab, load] of Object.entries(table)) {
      const mod = await load();
      if (!Array.isArray(mod.__iconNode)) throw new Error(`lucide icon "${kebab}" exports no __iconNode`);
      out.push([kebab, mod.__iconNode, String(mod.default?.displayName ?? '')]);
    }
    return out;
  }

  /**
   * Write the names file and the per-icon modules into every target public directory.
   * Returns what was written so the caller can log it.
   */
  static async emit(namesFile: string, publicDirs: string[]): Promise<{ version: string; count: number; dirs: string[] }> {
    const version = LucideIconNodeEmitter.lucideVersion;
    const icons = await LucideIconNodeEmitter.collect();
    const dirs: string[] = [];
    for (const publicDir of publicDirs) {
      const iconsDir = LucideIconNodeEmitter.iconsDir(publicDir);
      if (existsSync(iconsDir)) rmSync(iconsDir, { recursive: true, force: true });
      const dir = LucideIconNodeEmitter.versionDir(publicDir, version);
      mkdirSync(dir, { recursive: true });
      for (const [kebab, node] of icons) {
        writeFileSync(path.join(dir, `${kebab}.js`), LucideIconNodeEmitter.iconModule(node), 'utf8');
      }
      writeFileSync(
        path.join(dir, RuntimeHostModule.taggedFile(RuntimeAssetConstants.LUCIDE_NAMESPACE_BASENAME)),
        LucideIconNodeEmitter.namespaceModule(icons.map(([kebab]) => kebab)),
        'utf8',
      );
      dirs.push(dir);
    }
    mkdirSync(path.dirname(namesFile), { recursive: true });
    const aliases = LucideIconNodeEmitter.aliases(icons.map(([kebab, , displayName]) => ({ kebab, displayName })));
    writeFileSync(namesFile, LucideIconNodeEmitter.namesDocument(version, icons.map(([kebab]) => kebab), aliases), 'utf8');
    return { version, count: icons.length, dirs };
  }
}
