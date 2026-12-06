import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { AliasEmitRewrite } from '../alias-emit-rewrite';
import { TyporSyntaxPlugin } from '../tsmi-syntax-plugin';
import { SourceWalk } from './source-walk';
import { SourceRestore } from './source-restore';
import { StaleEmitPrune } from '../stale-emit-prune';
import { EmptyReExportPrune } from '../empty-re-export-prune';
import { TyporCommand } from './tsmi-command';
import { WorkspaceRoot } from './workspace-root';

/**
 * `typescript-multiple-inheritance build [tsc args…]` — run `tsc` over sources that use typescript-multiple-inheritance's extended syntax.
 *
 * `tsc` cannot parse `class X extends A, B`. Mirroring the tree defeats project references and workspace
 * symlinks, so instead the affected files are rewritten IN PLACE, the build runs, and the originals are
 * put back by {@link SourceRestore} — on a normal exit, on a throw, AND on a terminating signal, which
 * a `finally` alone never sees (see that class for what an interrupted build used to leave behind).
 *
 * Only files that actually use the extended syntax are touched, and the rewrite is line-preserving, so
 * diagnostics and emitted sourcemaps stay accurate.
 *
 *   typescript-multiple-inheritance build              # plain `tsc`
 *   typescript-multiple-inheritance build -b           # build mode
 *   typescript-multiple-inheritance build -p tsconfig.json
 */
export class BuildCommand extends TyporCommand {
  readonly summary = 'Run tsc with typescript-multiple-inheritance extended syntax understood [tsc args…].';

  run(argv: string[]): number {
    const workspace = WorkspaceRoot.find();
    const packagesDir = path.join(workspace, 'packages');

    const rejected = BuildCommand.rejectPositional(argv);
    if (rejected !== null) return rejected;

    const aliasesByPackage = new Map<string, unknown>();
    const aliasesFor = (file: string): any => {
      const pkg = path.relative(packagesDir, file).split(path.sep)[0];
      if (!aliasesByPackage.has(pkg)) {
        aliasesByPackage.set(pkg, AliasEmitRewrite.aliasesOf(path.join(packagesDir, pkg)));
      }
      return aliasesByPackage.get(pkg);
    };

    const restore = new SourceRestore();
    const stopListening = restore.onSignal();
    try {
      for (const file of SourceWalk.files(packagesDir)) {
        const source = readFileSync(file, 'utf8');
        const aliases = aliasesFor(file);
        const needsAlias = AliasEmitRewrite.handles(source, aliases);
        const needsSyntax = TyporSyntaxPlugin.handles(source);
        if (!needsAlias && !needsSyntax) continue;
        restore.remember(file, source);
        let next = needsSyntax ? TyporSyntaxPlugin.transform(source) : source;
        if (needsAlias) next = AliasEmitRewrite.transform(next, file, aliases);
        writeFileSync(file, next, 'utf8');
      }
      // Run the caller's OWN tsc invocation, in the caller's OWN cwd — each package keeps its exact build
      // semantics (`tsc`, `tsc -b`, `tsc -p x`); typescript-multiple-inheritance only supplies the transformed source underneath.
      const tsc = path.join(workspace, 'node_modules/.bin/tsc');
      const run = spawnSync(tsc, argv, { encoding: 'utf8', cwd: process.cwd() });
      process.stdout.write((run.stdout || '') + (run.stderr || ''));
      console.log(`[typescript-multiple-inheritance] tsc ${argv.join(' ')} (${restore.size} file(s) rewritten: extended syntax / package alias)`);
      // tsc only writes, so output for a deleted module stays in dist and keeps shipping. Prune AFTER
      // a successful build only: a failed one may have emitted nothing, and pruning then would delete
      // the last working output over a typo.
      if ((run.status ?? 0) === 0) {
        BuildCommand.pruneStaleEmit(argv);
        BuildCommand.pruneEmptyReExports(argv);
      }
      return run.status ?? 0;
    } finally {
      restore.restore();
      stopListening();
    }
  }

  /**
   * Drop `export *` lines that only load an empty module — see {@link EmptyReExportPrune}. For `tsc -b`
   * the project is the one named after `-b` (or the cwd's), and every project it references.
   *
   * Never fails the build, for the same reason as the stale-output prune below.
   */
  private static pruneEmptyReExports(argv: string[]): void {
    const projectAt = argv.findIndex((arg) => arg === '-p' || arg === '--project');
    const buildAt = argv.findIndex((arg) => arg === '-b' || arg === '--build');
    const named = projectAt >= 0 ? argv[projectAt + 1]
      : buildAt >= 0 && argv[buildAt + 1] && !argv[buildAt + 1].startsWith('-') ? argv[buildAt + 1] : undefined;
    const project = named ? path.resolve(process.cwd(), named) : path.join(process.cwd(), 'tsconfig.json');
    try {
      const removed = EmptyReExportPrune.apply(project);
      if (removed) console.log(`[typescript-multiple-inheritance] dropped ${removed} re-export(s) of modules that compile to nothing.`);
    } catch {
      // Leaving the lines in is the state tsc produced; a throw here would fail a build that succeeded.
    }
  }

  /**
   * Remove emitted files whose source is gone, for whichever project this invocation built.
   *
   * Never fails the build: a prune that cannot run leaves stale output, which is the state the build
   * was already in, while a throw here would break a build that actually succeeded.
   */
  private static pruneStaleEmit(argv: string[]): void {
    const at = argv.findIndex((arg) => arg === '-p' || arg === '--project');
    const project = at >= 0 && at + 1 < argv.length
      ? path.resolve(process.cwd(), argv[at + 1])
      : path.join(process.cwd(), 'tsconfig.json');
    try {
      const removed = StaleEmitPrune.apply(project);
      if (removed.length) {
        console.log(`[typescript-multiple-inheritance] pruned ${removed.length} stale output file(s) whose source no longer exists.`);
      }
    } catch {
      // See the doc above: stale output is the status quo, a thrown error is a regression.
    }
  }

  /**
   * A POSITIONAL path (`typescript-multiple-inheritance build packages/core`) makes tsc treat it as a file list, which silently
   * ignores tsconfig.json — no outDir, so `.js`/`.d.ts` land beside every source. Those duplicate modules
   * then break `Enum` reference identity at runtime (two copies of the same enum). Refuse it outright.
   *
   * In BUILD mode (`-b`) a positional is a project path and tsconfig is still honoured, so it is fine.
   *
   * Returns the exit code to stop with, or `null` to continue.
   */
  private static rejectPositional(argv: string[]): number | null {
    const buildMode = argv.some((a) => a === '-b' || a === '--build');
    const args = buildMode ? [] : argv;
    for (let at = 0; at < args.length; at += 1) {
      const arg = args[at];
      // The VALUE of `-p`/`--project` is a project path, not a positional — and it may be absolute, so
      // it never matches the bare-`tsconfig.json` shape below. Refusing it made `tsmi build -p <abs>`
      // impossible, which is exactly how `dts-bundle` invokes a declaration project.
      if (arg === '-p' || arg === '--project') { at += 1; continue; }
      if (!arg.startsWith('-') && !/^(tsconfig[\w.-]*\.json)$/.test(arg)) {
        console.error(`[typescript-multiple-inheritance] refusing positional argument "${arg}": tsc would ignore tsconfig.json and emit\n` +
          `        build output beside your sources. Pass flags only (e.g. \`-b\`, \`-p tsconfig.json\`).`);
        return 2;
      }
    }
    return null;
  }
}
