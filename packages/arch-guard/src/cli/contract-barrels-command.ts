import path from 'node:path';
import { ContractBarrel } from '../contract-barrel';
import { ImportGuard } from '../import-guard';
import { PublishedEntries } from '../published-entries';
import { ArchorCommand } from './arch-guard-command';
import { FrameworkRoot } from './framework-root';

/**
 * `arch-guard contract-barrels` — each package's interfaces and enums are published by its generated
 * `contracts.generated.ts`, which must be current, and no entry lists one of them by hand.
 *
 *   arch-guard contract-barrels           # check (what CI runs)
 *   arch-guard contract-barrels --write   # regenerate every generated file
 */
export class ContractBarrelsCommand extends ArchorCommand {
  readonly summary = 'Interfaces and enums are published by the generated contracts barrel, never listed by hand.';

  run(argv: string[]): number {
    const framework = FrameworkRoot.find();
    const aliases = ImportGuard.packageAliases();
    const write = argv.includes('--write');
    const stale = ContractBarrel.sync(framework, aliases, write);

    const handWritten = ContractBarrel.packages(framework, aliases)
      .flatMap(({ srcDir, alias }) => ContractBarrel.handWritten(PublishedEntries.of(path.dirname(srcDir)), alias));

    if (write) {
      console.log(`[contract-barrels] ${stale.length} file(s) regenerated.`);
    } else if (stale.length) {
      console.error('[contract-barrels] out of date — run `arch-guard contract-barrels --write`:');
      for (const file of stale) console.error(`- ${path.relative(framework, file)}`);
    }
    if (handWritten.length) {
      console.error('[contract-barrels] these entries re-export an interface or enum by hand; the generated barrel already does:');
      for (const { file, line } of handWritten) console.error(`- ${path.relative(framework, file)}: ${line}`);
    }
    if ((!write && stale.length) || handWritten.length) return 1;
    if (!write) console.log('[contract-barrels] OK');
    return 0;
  }
}
