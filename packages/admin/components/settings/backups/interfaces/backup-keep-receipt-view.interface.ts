/** What the server's backup job last reported applying: when, and the three numbers it used. */
export interface IBackupKeepReceiptView {
  readAt: string;
  daily: number;
  weekly: number;
  monthly: number;
}
