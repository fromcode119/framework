import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { PluginAliasMigration } from '../plugin-alias-migration';
import { ArchorCommand } from './arch-guard-command';
import { ExtensionTrees } from './extension-trees';

/**
 * `arch-guard plugin-alias` — rewrite a plugin's relative in-package imports to its `@plugin/` alias.
 *
 *   arch-guard plugin-alias <slug>           # DRY RUN — report what would change
 *   arch-guard plugin-alias <slug> --apply   # write the files
 *   arch-guard plugin-alias --all [--apply]  # every plugin
 *   arch-guard plugin-alias --appearance [<slug>] [--apply]  # appearances, to `@appearance/`
 *
 * Dry run is the default on purpose: this edits thousands of lines across repositories that are not
 * covered by the framework's git history.
 */
export class PluginAliasCommand extends ArchorCommand {
  readonly summary = 'Rewrite a plugin\'s (or an appearance\'s) relative in-package imports to its own alias.';

  /** A codemod: it REWRITES source. CI must never run it — a check that edits the tree it is
   *  checking cannot be trusted to have checked anything. */
  readonly runsInCi = false;

  private static pluginDirs(base: string | null): string[] {
    if (!base || !existsSync(base)) return [];
    return readdirSync(base)
      .map((name) => path.join(base, name))
      .filter((dir) => statSync(dir).isDirectory() && existsSync(path.join(dir, 'src')));
  }

  private static appearanceDirs(base: string | null): string[] {
    if (!base || !existsSync(base)) return [];
    return readdirSync(base)
      .map((name) => path.join(base, name))
      .filter((dir) => statSync(dir).isDirectory() && existsSync(path.join(dir, 'index.ts')));
  }

  /** Appearances have no `src/`, so they are found by their entry and rewritten to `@appearance/`. */
  private static runAppearances(argv: string[]): number {
    const base = ExtensionTrees.dir('appearance');
    const apply = argv.includes('--apply');
    const slug = argv.find((arg) => !arg.startsWith('--'));
    const targets = slug ? [path.join(base ?? '', slug)] : PluginAliasCommand.appearanceDirs(base);
    let total = 0;
    for (const dir of targets) {
      const changes = PluginAliasMigration.run(dir, apply, PluginAliasMigration.APPEARANCE_ALIAS);
      total += changes.length;
      console.log(`  ${path.basename(dir).padEnd(18)} ${String(changes.length).padStart(5)} specifier(s)`);
    }
    console.log(`\n[plugin-alias] ${total} specifier(s) ${apply ? 'REWRITTEN' : 'would change (dry run — pass --apply)'}.`);
    return 0;
  }

  run(argv: string[]): number {
    if (argv.includes('--appearance')) return PluginAliasCommand.runAppearances(argv);
    const plugins = ExtensionTrees.dir('plugins');
    const apply = argv.includes('--apply');
    const all = argv.includes('--all');
    const slug = argv.find((arg) => !arg.startsWith('--'));

    if (!all && !slug) {
      console.error('Usage: arch-guard plugin-alias <slug> [--apply]   |   arch-guard plugin-alias --all [--apply]');
      return 1;
    }

    const targets = all
      ? PluginAliasCommand.pluginDirs(plugins)
      : [path.join(plugins ?? '', String(slug))];

    let total = 0;
    for (const dir of targets) {
      if (!existsSync(path.join(dir, 'src'))) {
        console.error(`  SKIP  ${path.basename(dir)} — no src/ directory`);
        continue;
      }
      const changes = PluginAliasMigration.run(dir, apply);
      total += changes.length;
      console.log(`  ${path.basename(dir).padEnd(18)} ${String(changes.length).padStart(5)} specifier(s)`);
      if (!all) for (const line of changes) console.log(`      ${line}`);
    }

    console.log(`\n[plugin-alias] ${total} specifier(s) ${apply ? 'REWRITTEN' : 'would change (dry run — pass --apply)'}.`);
    return 0;
  }
}
