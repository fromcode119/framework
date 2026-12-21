import path from 'path';
import { DatabaseConnectionUrls, DatabaseFactory } from '@fromcode119/database';
import { ProjectPaths } from '@core/config/paths';
import { ErasureLedger } from '@core/plugin/services/people/replay/erasure-ledger';
import { NightlyBackupFiles } from '@core/management/nightly/nightly-backup-files';
import { NightlyBackupFolders } from '@core/management/nightly/nightly-backup-folders';
import { NightlyBackupStore } from '@core/management/nightly/nightly-backup-store';
import { INightlyBackupSnapshotInfo } from '@core/management/nightly/interfaces/nightly-backup-snapshot-info.interface';

/**
 * Puts a nightly copy back: the database first, then the folders.
 *
 * The database goes first because it is the step that can refuse — it is one transaction, so a dump
 * that does not apply leaves the database and every file exactly as they were. The folders are then
 * made equal to the copy: what it holds is written back and what was added since is removed.
 *
 * The erasure ledger in `data/` is the one file not taken back in time: the erasures made since the copy
 * are merged in again, so the api erases those people from the restored data once more.
 */
export class NightlyBackupRestore {
  static async restore(snapshot: INightlyBackupSnapshotInfo): Promise<void> {
    const ledger = new ErasureLedger();
    const erasures = ledger.read();

    if (snapshot.manifest.database) {
      const url = DatabaseConnectionUrls.migration();
      const handler = url ? DatabaseFactory.createBackupHandler(url) : null;
      if (!url || !handler) throw new Error('The copy holds a database, but this deployment has no database to restore it into.');
      await handler.restoreBackup(url, path.join(snapshot.path, snapshot.manifest.database), ProjectPaths.getProjectRoot());
    }

    const held = new Set(snapshot.manifest.folders.map((folder) => folder.key));
    for (const folder of NightlyBackupFolders.all()) {
      if (!held.has(folder.key)) continue;
      await NightlyBackupFiles.restore(path.join(snapshot.path, NightlyBackupStore.FILES, folder.key), folder.dir);
    }
    ledger.merge(erasures);
  }
}
