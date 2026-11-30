#!/usr/bin/env node
import { ProcessEntry } from '@fromcode119/core/process';
import { ErasureBackfillCli } from '@api/cli/erasure-backfill-cli';

/** `node dist/cli/erasure-backfill.js …` — the CLI's exit code is `main`'s number. */
@ProcessEntry.start('erasure-backfill')
export class ErasureBackfillBin {
  static main(argv: string[]): Promise<number> {
    return ErasureBackfillCli.main(argv);
  }
}
