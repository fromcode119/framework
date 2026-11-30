import fs from 'fs';
import path from 'path';
import { DatabaseConnectionUrls, DatabaseFactory } from '@fromcode119/database';
import {
  AppliedErasureStore, DatabaseConnectionFileService, ErasureLedger, ErasureReplayService, SystemConstants,
} from '@fromcode119/core';

/**
 * What to run after restoring a backup: deleted accounts the backup brought back are erased again.
 *
 * ```
 * node dist/cli/erasure-replay.js [--ledger /path/erasure-ledger.jsonl] [--execute]
 *   [--wait <seconds>] [--database postgres://…]
 * ```
 *
 * `--ledger` is the NEWEST copy of the erasure list — saved from the server before the restore, or
 * taken from the latest backup. It is merged into the live one; nothing is ever removed from either.
 *
 * The command does not erase by itself: plugin data and files are erased by the plugins, which are
 * loaded only in the running api. With `--execute` it hands the list over and waits until the api's
 * `erasure-replay` task has applied it. PREVIEW IS THE DEFAULT.
 */
export class ErasureReplayCli {
  private static readonly DEFAULT_WAIT_SECONDS = 600;
  private static readonly POLL_MS = 5000;

  static async main(argv: string[]): Promise<number> {
    const args = ErasureReplayCli.parse(argv);
    if (args.help) {
      console.log(ErasureReplayCli.usage());
      return 0;
    }

    const ledger = new ErasureLedger();
    const source = args.ledger ? path.resolve(args.ledger) : '';
    if (source && !fs.existsSync(source)) throw new Error(`No ledger file at ${source}.`);
    const incoming = source ? new ErasureLedger(source).read() : [];
    const fresh = ledger.missing(incoming);
    if (args.execute) ledger.merge(fresh);

    DatabaseConnectionFileService.adopt(); // the database the setup wizard wrote down, as the api reads it
    const url = args.database || DatabaseConnectionUrls.migration() || DatabaseConnectionUrls.runtime();
    if (!url) throw new Error('No database: pass --database or set DATABASE_MIGRATION_URL / DATABASE_URL.');
    const db = DatabaseFactory.create(url);
    await db.connect();
    db.markAsPlatformConnection();

    const records = args.execute ? ledger.read() : [...ledger.read(), ...fresh];
    let pending = await ErasureReplayCli.pending(db, records);
    console.log(`Erasure ledger ${ledger.file}: ${records.length} erasure(s), ${fresh.length} new from --ledger.`);
    console.log(`Not yet applied to this database: ${pending.length}.`);
    for (const line of pending) console.log(`  ${line}`);

    if (!args.execute) {
      console.log('PREVIEW. Nothing was written. Pass --execute to hand these to the running api.');
      return 0;
    }

    const deadline = Date.now() + args.waitSeconds * 1000;
    while (pending.length && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, ErasureReplayCli.POLL_MS));
      pending = await ErasureReplayCli.pending(db, records);
    }
    if (pending.length === 0) {
      console.log('Done: every erasure in the ledger has been applied to this database.');
      return 0;
    }
    console.log(`STILL NOT APPLIED after ${args.waitSeconds}s: ${pending.length}.`);
    for (const line of pending) console.log(`  ${line}`);
    console.log('Check that the api is running; its log (personal-data) names what could not run.');
    return 1;
  }

  /** One line per unfinished erasure. A database from before this feature has had none of them. */
  private static async pending(db: any, records: ReturnType<ErasureLedger['read']>): Promise<string[]> {
    const known = await db.tableExists(SystemConstants.TABLE.APPLIED_ERASURES);
    const applied = known ? await new AppliedErasureStore(db).all() : new Map<string, Set<string>>();
    return records.flatMap((record) => {
      const outstanding = ErasureReplayService.outstanding(record, applied.get(record.id));
      return outstanding.length
        ? [`${record.erasedAt} account ${record.userId ?? '(none)'} site ${record.tenantId ?? '-'}: ${outstanding.join(', ')}`]
        : [];
    });
  }

  private static parse(argv: string[]) {
    const args = { ledger: '', database: '', waitSeconds: ErasureReplayCli.DEFAULT_WAIT_SECONDS, execute: false, help: false };
    for (let at = 0; at < argv.length; at += 1) {
      const flag = argv[at];
      const next = (): string => String(argv[++at] ?? '');
      if (flag === '--ledger') args.ledger = next();
      else if (flag === '--database') args.database = next();
      else if (flag === '--wait') args.waitSeconds = Math.max(0, Number(next()) || 0);
      else if (flag === '--execute') args.execute = true;
      else if (flag === '--help' || flag === '-h') args.help = true;
      else throw new Error(`Unknown argument "${flag}".\n${ErasureReplayCli.usage()}`);
    }
    return args;
  }

  private static usage(): string {
    return [
      'Erase again, after a restore, the accounts that were deleted since the backup.',
      '',
      '  --ledger <path>    the newest copy of data/erasure-ledger.jsonl, merged into the live one',
      '  --execute          hand the list to the running api and wait; without it this only previews',
      `  --wait <seconds>   how long to wait for the api (default ${ErasureReplayCli.DEFAULT_WAIT_SECONDS})`,
      '  --database <url>   defaults to DATABASE_MIGRATION_URL / DATABASE_URL',
    ].join('\n');
  }
}
