import fs from 'fs';
import path from 'path';
import { DatabaseConnectionUrls, DatabaseFactory } from '@fromcode119/database';
import { DatabaseConnectionFileService, ErasureBackfill, ErasureLedger, PersonalDataErasureService } from '@fromcode119/core';

/**
 * Writes down the accounts that were erased before erasures were recorded, so a restored backup can
 * erase them again.
 *
 * ```
 * node dist/cli/erasure-backfill.js --out /path/backfill.jsonl [--datasets slug:key=strategy,…]
 *   [--site <id>] [--database postgres://…]
 * ```
 *
 * It only READS the database and writes the `--out` file. `erasure-replay --ledger <that file>` then
 * previews it, and `--execute` hands it to the running api, which also runs those datasets once on the
 * live data.
 */
export class ErasureBackfillCli {
  static async main(argv: string[]): Promise<number> {
    const args = ErasureBackfillCli.parse(argv);
    if (args.help) {
      console.log(ErasureBackfillCli.usage());
      return 0;
    }
    if (!args.out) throw new Error(`Pass --out <file>.\n${ErasureBackfillCli.usage()}`);
    const out = path.resolve(args.out);
    if (fs.existsSync(out)) throw new Error(`${out} already exists; name a new file.`);

    DatabaseConnectionFileService.adopt();
    const url = args.database || DatabaseConnectionUrls.migration() || DatabaseConnectionUrls.runtime();
    if (!url) throw new Error('No database: pass --database or set DATABASE_MIGRATION_URL / DATABASE_URL.');
    const db = DatabaseFactory.create(url);
    await db.connect();
    db.markAsPlatformConnection();

    // The framework's datasets at their declared defaults; a plugin's are loaded only in the running api.
    const strategies = Object.fromEntries([
      ...new PersonalDataErasureService(db).listDatasets().map((dataset) => [`platform:${dataset.key}`, dataset.defaultStrategy]),
      ...args.datasets,
    ]);
    const known = new Set(new ErasureLedger().read().map((record) => String(record.userId)));
    const { records, unplaced } = await new ErasureBackfill(db).records(strategies, known, args.site || null);
    new ErasureLedger(out).merge(records);

    console.log(`Wrote ${records.length} erased account(s) to ${out}.`);
    console.log(`Datasets in each: ${Object.entries(strategies).map(([id, strategy]) => `${id}=${strategy}`).join(', ')}`);
    if (unplaced.length) console.log(`NOT written, no site known (pass --site): accounts ${unplaced.join(', ')}.`);
    return unplaced.length ? 1 : 0;
  }

  private static parse(argv: string[]) {
    const args = { out: '', site: '', database: '', datasets: [] as string[][], help: false };
    for (let at = 0; at < argv.length; at += 1) {
      const flag = argv[at];
      const next = (): string => String(argv[++at] ?? '');
      if (flag === '--out') args.out = next();
      else if (flag === '--site') args.site = next();
      else if (flag === '--database') args.database = next();
      else if (flag === '--datasets') args.datasets = next().split(',').filter(Boolean).map(ErasureBackfillCli.dataset);
      else if (flag === '--help' || flag === '-h') args.help = true;
      else throw new Error(`Unknown argument "${flag}".\n${ErasureBackfillCli.usage()}`);
    }
    return args;
  }

  private static dataset(pair: string): string[] {
    const [id, strategy] = pair.split('=');
    if (!id?.includes(':') || !strategy) throw new Error(`--datasets takes slug:key=strategy, not "${pair}".`);
    return [id, strategy];
  }

  private static usage(): string {
    return [
      'Record the accounts erased before erasures were recorded.',
      '',
      '  --out <file>       the new ledger file to write (required)',
      '  --datasets <list>  plugin datasets to include: slug:key=strategy,…',
      '  --site <id>        the site of an account whose deletion left no log line',
      '  --database <url>   defaults to DATABASE_MIGRATION_URL / DATABASE_URL',
    ].join('\n');
  }
}
