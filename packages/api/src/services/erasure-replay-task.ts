import { ErasureReplayService } from '@fromcode119/core';
import { ErasureSignInLock } from '@api/services/erasure-sign-in-lock';

/**
 * The scheduled task that applies erasures a restored database has not had. It runs in the api because
 * that is where plugins are loaded, and on a timer because they register their datasets after boot and
 * the ledger can be topped up (`erasure-replay`) while the api runs.
 */
export class ErasureReplayTask {
  static readonly NAME = 'erasure-replay';
  static readonly SCHEDULE = '1m';

  static async register(manager: any, auth: { hashPassword(password: string): Promise<string> }): Promise<void> {
    await manager.scheduler.register(ErasureReplayTask.NAME, ErasureReplayTask.SCHEDULE, async () => {
      await new ErasureReplayService(manager.db, (userId) => ErasureSignInLock.lock(manager.db, auth, userId)).run();
    });
  }
}
