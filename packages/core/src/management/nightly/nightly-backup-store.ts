import fs from 'fs';
import path from 'path';
import * as tar from 'tar';
import { BackupService } from '@core/management/backup-service';
import { INightlyBackupManifest } from '@core/management/nightly/interfaces/nightly-backup-manifest.interface';
import { INightlyBackupSnapshotInfo } from '@core/management/nightly/interfaces/nightly-backup-snapshot-info.interface';
import { INightlyBackupStatus } from '@core/management/nightly/interfaces/nightly-backup-status.interface';

/**
 * Where the platform keeps its nightly copies: `backups/nightly/<YYYY-MM-DD>/`, one folder per day.
 *
 * A copy is written into `<date>.partial` and renamed only once its manifest is in, so a folder with a
 * plain date for a name is always a finished copy and a run that stopped half-way is never listed as one.
 */
export class NightlyBackupStore {
  static readonly SUBDIR = 'nightly';
  static readonly MANIFEST = 'manifest.json';
  static readonly FILES = 'files';
  static readonly PARTIAL_SUFFIX = '.partial';
  private static readonly STATUS = 'status.json';
  private static readonly DATE = /^\d{4}-\d{2}-\d{2}$/;

  constructor(readonly directory: string = BackupService.getBackupsDirectory(NightlyBackupStore.SUBDIR)) {}

  static isSnapshotName(name: string): boolean {
    return NightlyBackupStore.DATE.test(name);
  }

  /** The finished copies, newest first. */
  list(): INightlyBackupSnapshotInfo[] {
    if (!fs.existsSync(this.directory)) return [];
    return fs.readdirSync(this.directory, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && NightlyBackupStore.isSnapshotName(entry.name))
      .map((entry) => this.read(entry.name))
      .filter((info): info is INightlyBackupSnapshotInfo => info !== null)
      .sort((left, right) => right.name.localeCompare(left.name));
  }

  /** The finished copy of `name`, or `null` when there is none. */
  read(name: string): INightlyBackupSnapshotInfo | null {
    if (!NightlyBackupStore.isSnapshotName(name)) return null;
    const folder = path.join(this.directory, name);
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(folder, NightlyBackupStore.MANIFEST), 'utf8')) as INightlyBackupManifest;
      return manifest && manifest.date === name ? { name, path: folder, manifest } : null;
    } catch {
      return null;
    }
  }

  /** A finished copy as a `.tar.gz` stream, made while it is read: the copy itself is a folder. */
  static archive(folder: string): tar.Pack {
    return tar.create({ gzip: true, cwd: folder, portable: true }, ['.']);
  }

  partialPath(date: string): string {
    return path.join(this.directory, `${date}${NightlyBackupStore.PARTIAL_SUFFIX}`);
  }

  /** Folders a run left unfinished. */
  partials(): string[] {
    if (!fs.existsSync(this.directory)) return [];
    return fs.readdirSync(this.directory)
      .filter((name) => name.endsWith(NightlyBackupStore.PARTIAL_SUFFIX))
      .map((name) => path.join(this.directory, name));
  }

  async remove(name: string): Promise<void> {
    if (!NightlyBackupStore.isSnapshotName(name)) throw new Error(`"${name}" is not a nightly copy.`);
    await fs.promises.rm(path.join(this.directory, name), { recursive: true, force: true });
  }

  readStatus(): INightlyBackupStatus | null {
    try {
      return JSON.parse(fs.readFileSync(path.join(this.directory, NightlyBackupStore.STATUS), 'utf8')) as INightlyBackupStatus;
    } catch {
      return null;
    }
  }

  /**
   * The copies folder, readable by the server's own user only: a copy holds the database dump and the
   * private files of every site.
   */
  ensureDirectory(): void {
    fs.mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    fs.chmodSync(this.directory, 0o700);
  }

  writeStatus(status: INightlyBackupStatus): void {
    this.ensureDirectory();
    const target = path.join(this.directory, NightlyBackupStore.STATUS);
    const temporary = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, `${JSON.stringify(status, null, 2)}\n`);
    fs.renameSync(temporary, target);
  }
}
