/** Optional mail was held back so the provider's plan keeps room for orders and passwords. Nothing was sent. */
export class EmailSendingLimitReachedError extends Error {
  static readonly CODE = 'email_sending_limit';
  readonly code = EmailSendingLimitReachedError.CODE;

  constructor(used: number, optionalLimit: number, hours: number) {
    super(`Held back: ${used} emails in the last ${hours} hours, and optional mail stops at ${optionalLimit} (Settings → Integrations → Email).`);
    this.name = 'EmailSendingLimitReachedError';
  }
}
