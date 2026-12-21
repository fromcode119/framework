/**
 * The nightly server copies (Settings → Backups): who makes them, at what hour, and how many are kept.
 * Part of `SystemConstants.META_KEY` — spread into `SystemMetaKeys.ALL` — and split out only for size.
 *
 * With the mode `platform` the api makes them itself (`NightlyBackupRun`). With `server` a program on the
 * server does; it reads the keep numbers from `data/backup-retention.json`, which {@link BackupKeepFile}
 * rewrites whenever one of them changes, and reports back in `data/backup-retention-read.json`.
 */
export class BackupKeepMetaKeys {
  static readonly ALL = {
    /** Newest daily copies to keep. */
    BACKUP_KEEP_DAILY: 'backup_keep_daily',
    /** Weekly copies to keep, counted after the daily ones. */
    BACKUP_KEEP_WEEKLY: 'backup_keep_weekly',
    /** Monthly copies to keep, counted after the weekly ones; the longest a deleted record can stay in a copy. */
    BACKUP_KEEP_MONTHLY: 'backup_keep_monthly',
    /** Who makes the nightly copies: `platform`, `server` or `off` (`NightlyBackupMode`). */
    BACKUP_NIGHTLY_MODE: 'backup_nightly_mode',
    /** The hour the platform makes its copy, `HH:MM` in the server's time. */
    BACKUP_NIGHTLY_AT: 'backup_nightly_at',
  } as const;
}
