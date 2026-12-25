import chalk from 'chalk';
import { Command } from 'commander';
import { IntegrationKeysDocument } from '@cli/services/integration-keys/integration-keys-document';
import { IntegrationKeysSync } from '@cli/services/integration-keys/integration-keys-sync';

/**
 * `fromcode integrations` — a site's keys, from the folder they are kept in to the site's Integrations.
 *
 * Works for any site and any integration an extension registers. Prints which fields were set, never a value.
 */
export class IntegrationKeysCommandService {
  static register(program: Command): void {
    const group = program.command('integrations').description('Save keys kept in files into the Integrations of a site');
    group
      .command('check <path>')
      .description(`Show what would be saved. <path> is an ${IntegrationKeysDocument.NAME}, or a folder holding one per site. Values are read only from inside it`)
      .option('--only <folder>', 'one site: the name of its folder inside <path>')
      .action((target: string, options: { only?: string }) => IntegrationKeysCommandService.run(target, options.only, false));
    group
      .command('push <path>')
      .description('Check, then save the keys')
      .option('--only <folder>', 'one site: the name of its folder inside <path>')
      .action((target: string, options: { only?: string }) => IntegrationKeysCommandService.run(target, options.only, true));
  }

  private static async run(target: string, only: string | undefined, save: boolean): Promise<void> {
    try {
      let failed = 0;
      for (const document of IntegrationKeysDocument.find(target, only)) {
        console.log(chalk.bold(`\n${[document.content.site, document.content.api].filter(Boolean).join(' at ')}`));
        try {
          await IntegrationKeysCommandService.site(new IntegrationKeysSync(document), save);
        } catch (error) {
          failed += 1;
          console.error(chalk.red(`  ${(error as Error).message}`));
        }
      }
      if (failed) process.exit(1);
    } catch (error) {
      console.error(chalk.red(`\n${(error as Error).message}`));
      process.exit(1);
    }
  }

  private static async site(sync: IntegrationKeysSync, save: boolean): Promise<void> {
    for (const change of await sync.plan()) {
      if (save) await sync.apply(change);
      const verb = save ? 'saved' : change.isNew ? 'would add' : 'would update';
      console.log(`  ${chalk.green(verb)} ${change.label}: ${change.fields.join(', ')}`);
      if (change.turnsOff.length) console.log(chalk.yellow(`    ${save ? 'turned off' : 'would turn off'}: ${change.turnsOff.join(', ')}`));
    }
  }
}
