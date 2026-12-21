/** What the platform's nightly run last did, as the backups list response carries it. */
export interface INightlyBackupStatusView {
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastSnapshot: string | null;
  lastError: string | null;
  /** What the last copy does not hold, and why. Absent in a status written before it was recorded. */
  lastWarnings?: string[];
}
