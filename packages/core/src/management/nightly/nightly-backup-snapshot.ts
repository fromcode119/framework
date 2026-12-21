import fs from 'fs';
import path from 'path';
import { DatabaseConnectionUrls, DatabaseFactory } from '@fromcode119/database';
import { ProjectPaths } from '@core/config/paths';
import { NightlyBackupFiles } from '@core/management/nightly/nightly-backup-files';
import { NightlyBackupFolders } from '@core/management/nightly/nightly-backup-folders';
import { NightlyBackupStore } from '@core/management/nightly/nightly-backup-store';
import { INightlyBackupFilePlan } from '@core/management/nightly/interfaces/nightly-backup-file-plan.interface';
import { INightlyBackupManifest } from '@core/management/nightly/interfaces/nightly-backup-manifest.interface';
import { INightlyBackupSnapshotInfo } from '@core/management/nightly/interfaces/nightly-backup-snapshot-info.interface';

/**
 * Makes one nightly copy: the database dump and the folders of {@link NightlyBackupFolders}, unchanged
 * files linked to the copy before (see {@link NightlyBackupFiles}). It is written as `<date>.partial`
 * and renamed when complete; anything that fails removes the partial folder and throws the reason.
 */
export class NightlyBackupSnapshot {
  /**
   * What a copy must leave free, so it never fills the disk the site itself runs on: 5% of the disk, but
   * never more than 2 GB (on a large disk 5% is far more than the site needs to keep running).
   */
  static readonly RESERVE_FRACTION = 0.05;
  static readonly RESERVE_MAX_BYTES = 2 * 1024 ** 3;

  static async create(store: NightlyBackupStore, date: string): Promise<INightlyBackupSnapshotInfo> {
    const previous = store.list()[0] ?? null;
    const partial = store.partialPath(date);
    store.ensureDirectory();
    await fs.promises.rm(partial, { recursive: true, force: true });
    await fs.promises.mkdir(path.join(partial, NightlyBackupStore.FILES), { recursive: true });
    try {
      const unreadable: string[] = [];
      const previousFiles = previous ? path.join(previous.path, NightlyBackupStore.FILES) : null;
      const plans: { key: string; plan: INightlyBackupFilePlan[] }[] = [];
      for (const folder of NightlyBackupFolders.all()) {
        plans.push({ key: folder.key, plan: await NightlyBackupFiles.plan(folder.dir, folder.key, previousFiles, unreadable) });
      }
      const added = plans.reduce((total, entry) => total + NightlyBackupFiles.addedBytes(entry.plan), 0);
      const lastDump = previous?.manifest.database ? NightlyBackupSnapshot.size(path.join(previous.path, previous.manifest.database)) : 0;
      NightlyBackupSnapshot.assertSpace(store.directory, added + lastDump);

      const warnings: string[] = [];
      const database = await NightlyBackupSnapshot.dumpDatabase(partial, warnings);
      for (const entry of plans) await NightlyBackupFiles.write(entry.plan, path.join(partial, NightlyBackupStore.FILES));
      if (unreadable.length) warnings.push(`Left out because the server's user may not read them: ${unreadable.slice(0, 10).join(', ')}${unreadable.length > 10 ? `, and ${unreadable.length - 10} more` : ''}.`);

      const dumpBytes = database ? NightlyBackupSnapshot.size(path.join(partial, database)) : 0;
      const folders = plans.map((entry) => ({ key: entry.key, files: entry.plan.filter((file) => !file.directory).length, bytes: entry.plan.reduce((total, file) => total + file.size, 0) }));
      const manifest: INightlyBackupManifest = {
        createdAt: new Date().toISOString(),
        date,
        database,
        folders,
        totalBytes: dumpBytes + folders.reduce((total, folder) => total + folder.bytes, 0),
        addedBytes: dumpBytes + added,
        warnings,
      };
      await fs.promises.writeFile(path.join(partial, NightlyBackupStore.MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
      const finished = path.join(store.directory, date);
      await fs.promises.rename(partial, finished);
      return { name: date, path: finished, manifest };
    } catch (error) {
      await fs.promises.rm(partial, { recursive: true, force: true });
      throw error;
    }
  }

  /** The dump's file name in `folder`, `null` with no database configured; throws when one was not written. */
  private static async dumpDatabase(folder: string, warnings: string[]): Promise<string | null> {
    const url = DatabaseConnectionUrls.migration();
    if (!url) return null;
    const handler = DatabaseFactory.createBackupHandler(url);
    if (!handler) throw new Error('This database has no backup tool, so no copy of it can be made.');
    const said: string[] = [];
    const dump = await handler.createBackup(url, {
      backupsPath: folder,
      timestamp: new Date().toISOString().replace(/[:.]/g, '-'),
      projectRoot: ProjectPaths.getProjectRoot(),
      warnings: said,
    });
    if (!dump || !fs.existsSync(dump)) throw new Error(said[0] || 'The database was not backed up: no dump was written.');
    warnings.push(...said);
    return path.basename(dump);
  }

  /** Refuses a copy that would leave less free than the reserve. */
  private static assertSpace(directory: string, needed: number): void {
    let free = 0;
    let total = 0;
    try {
      const stats = fs.statfsSync(directory);
      free = Number(stats.bavail) * Number(stats.bsize);
      total = Number(stats.blocks) * Number(stats.bsize);
    } catch {
      return;
    }
    if (free - needed * 1.1 < Math.min(total * NightlyBackupSnapshot.RESERVE_FRACTION, NightlyBackupSnapshot.RESERVE_MAX_BYTES)) {
      const gb = (bytes: number) => (bytes / 1024 ** 3).toFixed(1);
      throw new Error(`Not enough free disk space: the copy needs about ${gb(needed)} GB and the disk has ${gb(free)} GB free of ${gb(total)} GB. Free space or keep fewer copies.`);
    }
  }

  private static size(file: string): number {
    try {
      return fs.statSync(file).size;
    } catch {
      return 0;
    }
  }
}
