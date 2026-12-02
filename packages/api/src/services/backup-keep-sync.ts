import { BackupKeepFile, BackupKeepValues } from '@fromcode119/core';

/**
 * Keeps `data/backup-retention.json` — the file the server's backup job reads — equal to the three
 * backup-copy settings. Called when one of them changes and once at start, so the file is never
 * missing after an upgrade and never older than the screen.
 */
export class BackupKeepSync {
  static apply(settings: Map<string, string>, logger: { error(message: string): void }): void {
    const result = BackupKeepFile.syncFromSettings((key) => settings.get(key));
    if (result.error) logger.error(`Could not write the backup-copy numbers for the backup job: ${result.error}`);
  }

  static onSettingUpdated(key: string, settings: Map<string, string>, logger: { error(message: string): void }): void {
    if (BackupKeepValues.isKey(key)) BackupKeepSync.apply(settings, logger);
  }
}
