import { NightlyBackupRun, PlatformSettingsService } from '@fromcode119/core';

/**
 * The scheduled task behind Settings → Backups → "Who makes the copies: the platform". It looks every few
 * minutes whether the day's copy is due ({@link NightlyBackupRun} decides, from the settings alone), so a
 * changed hour applies without a restart and a server that was down at that hour still makes the copy.
 */
export class NightlyBackupTask {
  static readonly NAME = 'nightly-backup';
  static readonly SCHEDULE = '5m';

  static async register(manager: any): Promise<void> {
    const run = new NightlyBackupRun((key) => PlatformSettingsService.getSetting(key));
    await manager.scheduler.register(NightlyBackupTask.NAME, NightlyBackupTask.SCHEDULE, async () => {
      await run.runIfDue();
    });
  }
}
