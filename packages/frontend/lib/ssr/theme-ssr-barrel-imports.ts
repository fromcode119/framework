import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Where one name a package's barrel exports really lives: the file, and the name that file exports it as. */
interface IBarrelTarget {
  fileUrl: string;
  exportedAs: string;
}

/**
 * Makes an extension's server bundle load only the exports it imports from a barrel package.
 *
 * A bundle leaves some packages external, so Node loads them at runtime — and for a package whose entry
 * is a barrel of thousands of small modules that means every one of them, in EVERY render host, to serve
 * a bundle that names a dozen. Measured on production: an icon set imported by name for a few icons cost
 * 6.4 MB of live heap per host before any page rendered, about 60 MB across the hosts of one container.
 * Node resolves such a package through its CommonJS `main`, which is the whole library in one file.
 *
 * A package is eligible only when it says, itself, that this is safe: `sideEffects: false`, an ES module
 * entry in `module`, and no `exports` map (which Node would have honoured instead). The barrel is read
 * once and each `export { default as A } from './a.js'` line becomes a name → file entry. An import is
 * rewritten only when EVERY name in it is found that way; anything else — a default import, a namespace
 * import, a name the barrel does not list — is left exactly as the bundle wrote it, so the worst case is
 * the old behaviour, never a missing export.
 */
export class ThemeSsrBarrelImports {
  private static readonly IMPORT = /import\s*\{([^}]*)\}\s*from\s*(["'])([^"'./][^"']*)\2\s*;?/g;
  private static readonly REEXPORT = /export\s*\{([^}]*)\}\s*from\s*(["'])([^"']+)\2/g;

  private readonly barrels = new Map<string, Map<string, IBarrelTarget> | null>();

  /** `source` with every eligible named import replaced by imports of the modules that define the names. */
  rewrite(source: string, parentUrl: string): string {
    if (!source.includes('import')) return source;
    let changed = false;
    const out = source.replace(ThemeSsrBarrelImports.IMPORT, (statement, names: string, _quote, specifier: string) => {
      const replacement = this.replacement(names, specifier, parentUrl);
      if (replacement === null) return statement;
      changed = true;
      return replacement;
    });
    return changed ? out : source;
  }

  private replacement(names: string, specifier: string, parentUrl: string): string | null {
    const barrel = this.barrelOf(specifier, parentUrl);
    if (!barrel) return null;
    const lines: string[] = [];
    for (const item of names.split(',')) {
      const part = item.trim();
      if (!part) continue;
      const match = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(part);
      if (!match) return null;
      const target = barrel.get(match[1]);
      if (!target) return null;
      lines.push(`import { ${target.exportedAs} as ${match[2] || match[1]} } from ${JSON.stringify(target.fileUrl)};`);
    }
    return lines.length ? lines.join('\n') : null;
  }

  private barrelOf(specifier: string, parentUrl: string): Map<string, IBarrelTarget> | null {
    if (!parentUrl.startsWith('file:')) return null;
    const packageDir = ThemeSsrBarrelImports.findPackage(specifier, dirname(fileURLToPath(parentUrl)));
    if (!packageDir) return null;
    if (!this.barrels.has(packageDir)) this.barrels.set(packageDir, ThemeSsrBarrelImports.readBarrel(packageDir));
    return this.barrels.get(packageDir) ?? null;
  }

  /** The directory of `specifier` as a plain package (no subpath), looked up the way Node walks `node_modules`. */
  private static findPackage(specifier: string, fromDir: string): string | null {
    if (specifier.startsWith('node:') || !/^(@[^/]+\/)?[^/@][^/]*$/.test(specifier)) return null;
    for (let dir = fromDir; ; dir = dirname(dir)) {
      const candidate = join(dir, 'node_modules', specifier);
      if (existsSync(join(candidate, 'package.json'))) return candidate;
      if (dirname(dir) === dir) return null;
    }
  }

  private static readBarrel(packageDir: string): Map<string, IBarrelTarget> | null {
    try {
      const manifest = JSON.parse(readFileSync(join(packageDir, 'package.json'), 'utf8')) as Record<string, unknown>;
      if (manifest.sideEffects !== false || manifest.exports || typeof manifest.module !== 'string') return null;
      const barrelPath = join(packageDir, manifest.module);
      const text = readFileSync(barrelPath, 'utf8');
      const names = new Map<string, IBarrelTarget>();
      for (const match of text.matchAll(ThemeSsrBarrelImports.REEXPORT)) {
        const file = match[3];
        if (!file.startsWith('./') && !file.startsWith('../')) continue;
        const fileUrl = pathToFileURL(join(dirname(barrelPath), file)).href;
        for (const item of match[1].split(',')) {
          const pair = /^\s*([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?\s*$/.exec(item);
          if (pair) names.set(pair[2] || pair[1], { fileUrl, exportedAs: pair[1] });
        }
      }
      return names.size ? names : null;
    } catch {
      return null;
    }
  }
}
