import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

/**
 * Drops `export * from` lines whose target compiles to an EMPTY module.
 *
 * An interface file compiles to nothing but `"use strict"` and the `__esModule` marker, yet `tsc` keeps
 * every `export * from './x.interface'` as a `require()` of it — it cannot know, file by file, that the
 * module has no values. A package entry that publishes its contracts this way therefore makes Node load
 * one empty module per interface at startup: core's generated contracts barrel alone is 566 of them,
 * which took the SDK's server entry from under 600 loaded modules to 861.
 *
 * Removing such a line changes nothing at runtime — there is nothing in the module to re-export — and
 * nothing for types, because the `.d.ts` beside it is left exactly as `tsc` wrote it. Repeats until
 * stable, so a barrel that held only interfaces becomes empty itself and is dropped from its parent.
 */
export class EmptyReExportPrune {
  /** `__exportStar(require("./x"), exports);` — tsc's CommonJS form of `export * from './x'`. */
  private static readonly STAR = /^__exportStar\(require\("(\.{1,2}\/[^"]+)"\), exports\);\r?\n/gm;

  /** What an emitted module with no values still contains. */
  private static readonly BOILERPLATE = [
    /^"use strict";$/,
    /^Object\.defineProperty\(exports, "__esModule", \{ value: true \}\);$/,
    /^\/\/.*$/,
    /^\s*$/,
  ];

  /** Every project this invocation built: the given one and, for `tsc -b`, everything it references. */
  static projects(projectPath: string, seen: Set<string> = new Set()): ts.ParsedCommandLine[] {
    const resolved = statSync(projectPath, { throwIfNoEntry: false })?.isDirectory()
      ? path.join(projectPath, 'tsconfig.json')
      : projectPath;
    if (seen.has(resolved) || !existsSync(resolved)) return [];
    seen.add(resolved);
    const parsed = ts.getParsedCommandLineOfConfigFile(resolved, {}, {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic: () => undefined,
    } as ts.ParseConfigFileHost);
    if (!parsed) return [];
    const out = [parsed];
    for (const reference of parsed.projectReferences ?? []) out.push(...EmptyReExportPrune.projects(reference.path, seen));
    return out;
  }

  /** @returns the number of lines removed across every project. */
  static apply(projectPath: string): number {
    let removed = 0;
    for (const project of EmptyReExportPrune.projects(projectPath)) {
      const outDir = project.options.outDir;
      if (!outDir || !existsSync(outDir)) continue;
      const files = EmptyReExportPrune.walk(outDir);
      for (let changed = true; changed;) {
        changed = false;
        for (const file of files) {
          const count = EmptyReExportPrune.pruneFile(file);
          if (count) { removed += count; changed = true; }
        }
      }
    }
    return removed;
  }

  private static pruneFile(file: string): number {
    const source = readFileSync(file, 'utf8');
    let count = 0;
    const next = source.replace(EmptyReExportPrune.STAR, (line, spec: string) => {
      const target = EmptyReExportPrune.target(path.dirname(file), spec);
      if (!target || !EmptyReExportPrune.isEmpty(target)) return line;
      count += 1;
      return '';
    });
    if (count) writeFileSync(file, next, 'utf8');
    return count;
  }

  private static target(dir: string, spec: string): string | null {
    const base = path.resolve(dir, spec);
    for (const candidate of [`${base}.js`, path.join(base, 'index.js')]) {
      if (existsSync(candidate)) return candidate;
    }
    return null;
  }

  /** True when every line is boilerplate, after the `__exportStar` helper tsc inlines is removed. */
  private static isEmpty(file: string): boolean {
    const text = readFileSync(file, 'utf8')
      .replace(/^var __createBinding = [\s\S]*?^\}\)\);\r?\n/m, '')
      .replace(/^var __exportStar = [\s\S]*?^\};\r?\n/m, '');
    return text.split('\n').every((line) => EmptyReExportPrune.BOILERPLATE.some((rule) => rule.test(line)));
  }

  private static walk(dir: string, out: string[] = []): string[] {
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full, { throwIfNoEntry: false })?.isDirectory()) EmptyReExportPrune.walk(full, out);
      else if (full.endsWith('.js')) out.push(full);
    }
    return out;
  }
}
