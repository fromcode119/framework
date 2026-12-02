import { BackupKeepValues } from '@core/management/backup-keep-values';

/**
 * What the server's backup job reports it last applied: when it read `backup-retention.json`, and the
 * numbers it ran its pruning with. Written by the job, never by this process, so an old or missing
 * receipt is the honest answer to "does anything read these numbers".
 */
export class BackupKeepReceipt {
  constructor(
    readonly readAt: string,
    readonly applied: BackupKeepValues,
  ) {}

  /** A receipt from the job's JSON, or `null` when the file is not one. */
  static parse(text: string): BackupKeepReceipt | null {
    try {
      const value = JSON.parse(text);
      const readAt = typeof value?.readAt === 'string' ? value.readAt : '';
      const applied = BackupKeepValues.fromJson(value);
      return readAt && !Number.isNaN(Date.parse(readAt)) && applied ? new BackupKeepReceipt(readAt, applied) : null;
    } catch {
      return null;
    }
  }
}
