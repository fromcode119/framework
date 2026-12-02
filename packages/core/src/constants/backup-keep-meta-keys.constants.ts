/**
 * How many copies of the server backup are kept (Settings → Backups). Part of `SystemConstants.META_KEY`
 * — spread into `SystemMetaKeys.ALL` — and split out only for size.
 *
 * The backup job is a program on the server, outside this process. It reads these numbers from
 * `data/backup-retention.json`, which {@link BackupKeepFile} rewrites whenever one of them changes, and
 * reports back in `data/backup-retention-read.json` so the screen can say whether anything reads them.
 */
export class BackupKeepMetaKeys {
  static readonly ALL = {
    /** Newest daily copies to keep. */
    BACKUP_KEEP_DAILY: 'backup_keep_daily',
    /** Weekly copies to keep, counted after the daily ones. */
    BACKUP_KEEP_WEEKLY: 'backup_keep_weekly',
    /** Monthly copies to keep, counted after the weekly ones; the longest a deleted record can stay in a copy. */
    BACKUP_KEEP_MONTHLY: 'backup_keep_monthly',
  } as const;
}
