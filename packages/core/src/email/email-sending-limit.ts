/**
 * How much mail a provider's plan lets one account send: `limit` messages in any `hours` hours, of which
 * `reserved` are kept for mail a person is waiting for (an order, a password). Every number is set on the
 * site's Email integration, because it belongs to the provider and the plan; nothing here has a default.
 */
export class EmailSendingLimit {
  constructor(readonly limit: number, readonly hours: number, readonly reserved: number) {}

  /** Optional mail (a campaign, a reminder) stops here, so the rest of the plan stays free. */
  get optionalLimit(): number {
    return Math.max(this.limit - this.reserved, 0);
  }

  /** The limit set on a provider's fields, or null when the operator has not given both the number and the period. */
  static of(config: Record<string, any> | null | undefined): EmailSendingLimit | null { // eslint-disable-line @typescript-eslint/no-explicit-any
    const folded = config?.sendingLimit;
    const limit = EmailSendingLimit.whole(folded?.limit ?? config?.sendLimit);
    const hours = EmailSendingLimit.whole(folded?.hours ?? config?.sendLimitHours);
    if (!limit || !hours) return null;
    return new EmailSendingLimit(limit, hours, EmailSendingLimit.whole(folded?.reserved ?? config?.sendReserved));
  }

  private static whole(value: unknown): number {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) && number > 0 ? number : 0;
  }
}
