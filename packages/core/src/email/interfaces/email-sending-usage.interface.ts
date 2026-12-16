/** What this site's mail account has sent against its plan, for the Emails page and `context.email.sendingRoom`. */
export interface IEmailSendingUsage {
  /** Emails the mail server accepted in the last `hours` hours. */
  used: number;
  hours: number;
  /** The plan's limit, or null when none is set on the Email integration. */
  limit: number | null;
  reserved: number;
  /** How many optional emails may still go now; null when no limit is set. */
  optionalLeft: number | null;
}
