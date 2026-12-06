import { TypeModifierGuard } from '../type-modifier-guard';
import { ArchorCommand } from './arch-guard-command';
import { ExtensionTrees } from './extension-trees';
import { GuardScope } from './guard-scope';

/** `arch-guard type-modifier` — no `import type`, `export type { … }` or inline `type X` specifier. */
export class TypeModifierCommand extends ArchorCommand {
  readonly summary = 'No `import type` / `export type { … }` — the compiler already drops type-only imports.';

  run(_argv: string[]): number {
    const offenders = TypeModifierGuard.scan(GuardScope.areas());

    if (!offenders.length) {
      console.log('[check-type-modifier] OK');
      return 0;
    }

    console.error('[check-type-modifier] these files write the `type` modifier on an import or export:');
    for (const { file, lines } of offenders) {
      console.error(`- ${ExtensionTrees.show(file)}`);
      for (const line of lines) console.error(`    ${line}`);
    }
    console.error('\nWrite `import { X } from …` — tsc, esbuild and SWC drop an import used only as a type,'
      + '\nso the keyword changes nothing that ships. To re-export an interface, write'
      + '\n`export * from \'<the file that declares it>\'`.');
    return 1;
  }
}
