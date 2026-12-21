/** What the last nightly run did, kept in `backups/nightly/status.json` for the backups screen. */
export interface INightlyBackupStatus {
  readonly lastAttemptAt: string | null;
  readonly lastSuccessAt: string | null;
  /** The folder name of the newest copy the last successful run made. */
  readonly lastSnapshot: string | null;
  /** Why the last run made no copy, or `null` when it made one. */
  readonly lastError: string | null;
  /** What that copy does not hold, and why (a table or folder the platform may not read). */
  readonly lastWarnings: string[];
}
