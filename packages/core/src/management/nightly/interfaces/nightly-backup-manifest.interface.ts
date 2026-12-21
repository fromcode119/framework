import { INightlyBackupFolder } from '@core/management/nightly/interfaces/nightly-backup-folder.interface';

/** What one nightly copy holds, written last into its folder: a folder without it is not a copy. */
export interface INightlyBackupManifest {
  readonly createdAt: string;
  /** The day it is the copy of, `YYYY-MM-DD` in the server's time; also its folder name. */
  readonly date: string;
  /** The database dump's file name inside the copy, or `null` for a deployment with no database configured. */
  readonly database: string | null;
  readonly folders: INightlyBackupFolder[];
  /** Everything the copy holds: database dump and files. */
  readonly totalBytes: number;
  /** What it newly took on disk: files that changed since the copy before it, and the dump. */
  readonly addedBytes: number;
  readonly warnings: string[];
}
