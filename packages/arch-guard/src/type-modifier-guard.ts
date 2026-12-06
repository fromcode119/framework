import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/**
 * No `import type`, `export type { … }` or inline `type X` specifier — anywhere.
 *
 * The keyword tells the compiler nothing it does not already know. tsc, esbuild and SWC all drop an
 * import whose names are used only as types, so `import { IFoo }` and `import type { IFoo }` compile
 * to the same bytes; measured on 2026-12-06 by building every extension both ways and comparing the
 * output. What the keyword DID do was split one statement into two spellings, so half the tree said
 * `import type` and half did not, for no difference anyone could observe.
 *
 * The one place a compiler genuinely cannot tell — re-exporting a type under `isolatedModules`, which
 * the Next apps require — is written `export * from '<the file that declares it>'`. An interface file
 * declares one contract, so that line publishes exactly that contract and nothing else.
 *
 * The one file the keyword is REQUIRED in: a plugin's seed, the file its `manifest.json` names under
 * `seeds`. The seeder `require()`s it with no bundler in between, so Node's own type stripping loads it,
 * and that loads every import it is not told is a type — a plain `import { IDatabaseManager }` there
 * fails with MODULE_NOT_FOUND and a new site is left without its defaults. Which file that is comes
 * from the manifest, not from a name list here.
 */
export class TypeModifierGuard {
  private static readonly SKIP_DIR = new Set([
    'node_modules', 'dist', '.next', 'build', 'coverage', '.git', '.expo',
  ]);

  /** The seed files a `manifest.json` in this directory declares, which Node loads without a bundler. */
  private static declaredSeeds(dir: string): string[] {
    let manifest: { seeds?: unknown };
    try { manifest = JSON.parse(readFileSync(path.join(dir, 'manifest.json'), 'utf8')); } catch { return []; }
    const seeds = Array.isArray(manifest.seeds) ? manifest.seeds : [manifest.seeds];
    return seeds.filter((seed): seed is string => typeof seed === 'string').map((seed) => path.resolve(dir, seed));
  }

  private static files(dir: string, out: string[] = []): string[] {
    let entries: string[];
    try { entries = readdirSync(dir); } catch { return out; }
    const seeds = new Set(TypeModifierGuard.declaredSeeds(dir));
    for (const entry of entries) {
      if (seeds.has(path.join(dir, entry))) continue;
      const full = path.join(dir, entry);
      if (statSync(full, { throwIfNoEntry: false })?.isDirectory()) {
        if (!TypeModifierGuard.SKIP_DIR.has(entry)) TypeModifierGuard.files(full, out);
      } else if (/\.tsx?$/.test(entry) && !entry.endsWith('.d.ts')) {
        out.push(full);
      }
    }
    return out;
  }

  /** The lines of one source that use the `type` modifier on an import or export. */
  static offendingLines(file: string, text: string): string[] {
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const lines: string[] = [];
    const report = (node: ts.Node): void => {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
      lines.push(`${line + 1}: ${node.getText(source).split('\n')[0]}`);
    };
    for (const statement of source.statements) {
      if (ts.isImportDeclaration(statement)) {
        const clause = statement.importClause;
        const bindings = clause?.namedBindings;
        if (clause?.isTypeOnly) report(statement);
        else if (bindings && ts.isNamedImports(bindings) && bindings.elements.some((element) => element.isTypeOnly)) report(statement);
      } else if (ts.isExportDeclaration(statement)) {
        const clause = statement.exportClause;
        if (statement.isTypeOnly) report(statement);
        else if (clause && ts.isNamedExports(clause) && clause.elements.some((element) => element.isTypeOnly)) report(statement);
      }
    }
    return lines;
  }

  /** Every source file under these roots that writes the modifier. */
  static scan(roots: readonly { area: string; dir: string }[]): Array<{ file: string; lines: string[] }> {
    const offenders: Array<{ file: string; lines: string[] }> = [];
    for (const { dir } of roots) {
      for (const file of TypeModifierGuard.files(dir)) {
        let text: string;
        try { text = readFileSync(file, 'utf8'); } catch { continue; }
        if (!/\btype\b/.test(text)) continue;
        const lines = TypeModifierGuard.offendingLines(file, text);
        if (lines.length) offenders.push({ file, lines });
      }
    }
    return offenders;
  }
}
