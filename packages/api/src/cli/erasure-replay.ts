#!/usr/bin/env node
import { ProcessEntry } from '@fromcode119/core/process';
import { ErasureReplayCli } from '@api/cli/erasure-replay-cli';

/** `node dist/cli/erasure-replay.js …` — the CLI's exit code is `main`'s number. */
@ProcessEntry.start('erasure-replay')
export class ErasureReplayBin {
  static main(argv: string[]): Promise<number> {
    return ErasureReplayCli.main(argv);
  }
}
