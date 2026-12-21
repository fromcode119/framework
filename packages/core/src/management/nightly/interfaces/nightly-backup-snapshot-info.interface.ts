import { INightlyBackupManifest } from '@core/management/nightly/interfaces/nightly-backup-manifest.interface';

/** A finished nightly copy on disk. */
export interface INightlyBackupSnapshotInfo {
  readonly name: string;
  readonly path: string;
  readonly manifest: INightlyBackupManifest;
}
