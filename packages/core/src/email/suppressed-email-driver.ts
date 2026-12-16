import { IEmailDriver, IEmailOptions } from '@fromcode119/email';
import { EmailSuppressionService } from '@core/email/email-suppression-service';
import { Logger } from '@core/logging';
import { EmailLogRecorder } from '@core/email/email-log-recorder';
import { SystemConstants } from '@core/constants/system.constants';
import { EmailRetryPolicy } from '@core/email/email-retry-policy';
import { EmailSendingMeter } from '@core/email/email-sending-meter';
import { IEmailSendingUsage } from '@core/email/interfaces/email-sending-usage.interface';
import { EmailLogStatus } from '@core/email/enums/email-log-status.enum';

/**
 * Wraps the configured email driver so the do-not-email list is enforced where mail LEAVES, rather than
 * in every caller that sends it.
 *
 * Checking in the callers was the alternative, and it fails the same way every time: one caller forgets,
 * and nobody notices because the symptom is an email that WAS sent — visible only to the recipient who
 * asked not to receive it.
 *
 * Recipients are filtered individually, so a message to three people where one has opted out still
 * reaches the other two. When every recipient is suppressed the send is skipped entirely and reported
 * as such, so a caller awaiting the result is not told a message went out that did not.
 */
export class SuppressedEmailDriver implements IEmailDriver {
  private static readonly logger = new Logger({ namespace: 'email-suppression' });

  private readonly log: EmailLogRecorder;

  constructor(
    private readonly inner: IEmailDriver,
    private readonly db: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    private readonly meter: EmailSendingMeter | null = null,
  ) {
    this.log = new EmailLogRecorder(db);
  }

  async send(options: IEmailOptions): Promise<any> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const category = (options as { category?: string })?.category;
    const requested = Array.isArray(options?.to) ? options.to : [options?.to];
    const addresses = requested.map((entry) => String(entry ?? '').trim()).filter(Boolean);

    const allowed: string[] = [];
    for (const address of addresses) {
      if (await EmailSuppressionService.isSuppressed(this.db, address, category)) {
        SuppressedEmailDriver.logger.info(
          `Suppressed ${category ? `"${category}" ` : ''}email to ${address} — the address is on the do-not-email list.`,
        );
        await this.log.record(options, address, EmailLogStatus.SUPPRESSED);
        continue;
      }
      allowed.push(address);
    }

    if (!allowed.length) {
      return { skipped: true, reason: 'suppressed', suppressed: addresses.length };
    }

    // Mail in a stream is optional (a campaign, a reminder); mail in none is an order or a password.
    if (category && !options.essential) await this.meter?.assertOptional(allowed.length);

    // `sender`, `template`, `sensitive` and `essential` are the platform's, not the transport's.
    const { sender: _sender, template: _template, sensitive: _sensitive, essential: _essential, ...outgoing } = options; // eslint-disable-line @typescript-eslint/no-unused-vars
    let result: unknown;
    try {
      result = await this.inner.send({ ...outgoing, to: allowed.length === 1 ? allowed[0] : allowed });
    } catch (error) {
      if (await this.keepForRetry(options, allowed, error)) return { queued: true };
      for (const address of allowed) await this.log.record(options, address, EmailLogStatus.FAILED, { error });
      throw error;
    }
    const rejected = EmailLogRecorder.rejected(result);
    for (const address of allowed) {
      const refused = rejected.has(address.toLowerCase());
      await this.log.record(options, address, refused ? EmailLogStatus.FAILED : EmailLogStatus.SENT, refused
        ? { result, error: 'The mail server rejected this recipient.' }
        : { result });
    }
    return result;
  }

  /**
   * An order or an alert that met a temporary failure is kept and sent again by the retry job. Optional mail
   * is its sender's to continue, and a sign-in or reset link is never stored — the person asks for another.
   */
  private async keepForRetry(options: IEmailOptions, addresses: string[], error: unknown): Promise<boolean> {
    if (options.sensitive || (options.category && !options.essential) || !EmailRetryPolicy.isTemporary(error)) return false;
    const retryAt = EmailRetryPolicy.nextAt(1);
    if (!retryAt) return false;
    let kept = 0;
    for (const address of addresses) kept += (await this.log.record(options, address, EmailLogStatus.RETRYING, { error, retryAt })) ? 1 : 0;
    // Kept for some but not all would be reported as safe while one is lost.
    if (kept && kept < addresses.length) SuppressedEmailDriver.logger.error(`Only ${kept} of ${addresses.length} recipients could be kept for another try.`);
    return kept === addresses.length;
  }

  /** One more attempt at a kept email. The attempt is claimed first, so two processes never send it twice. */
  async retry(row: any): Promise<{ gaveUp: boolean; attempts?: number; reason?: string } | null> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const made = Number(row.attempts) || 0;
    const nextAt = EmailRetryPolicy.nextAt(made + 1);
    const claimed = await this.db.update(SystemConstants.TABLE.EMAIL_LOG, { id: row.id, status: EmailLogStatus.RETRYING.value, attempts: made }, {
      attempts: made + 1, retry_at: nextAt,
    });
    if (!claimed) return null;
    if (await EmailSuppressionService.isSuppressed(this.db, row.to_address, row.category ?? undefined)) {
      await this.log.settle(row.id, EmailLogStatus.SUPPRESSED, {});
      return { gaveUp: false };
    }
    try {
      const result = await this.inner.send({
        to: row.to_address, subject: row.subject ?? '', html: row.html ?? undefined, text: row.text ?? undefined, from: row.from_address ?? undefined,
      });
      await this.log.settle(row.id, EmailLogStatus.SENT, { result });
      return { gaveUp: false };
    } catch (error) {
      const again = nextAt !== null && EmailRetryPolicy.isTemporary(error);
      await this.log.settle(row.id, again ? EmailLogStatus.RETRYING : EmailLogStatus.FAILED, { error });
      return again ? { gaveUp: false } : { gaveUp: true, attempts: made + 1, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  /**
   * Manage the do-not-email list. Exposed HERE so an extension reaches it through `context.email` — the
   * table is a framework system table, and an extension reading or writing one directly is the
   * isolation boundary this codebase does not cross.
   */
  async suppress(address: string, category?: string, source?: string): Promise<void> {
    await EmailSuppressionService.suppress(this.db, address, category, source);
  }

  async unsuppress(address: string, category?: string): Promise<void> {
    await EmailSuppressionService.unsuppress(this.db, address, category);
  }

  async isSuppressed(address: string, category?: string): Promise<boolean> {
    return EmailSuppressionService.isSuppressed(this.db, address, category);
  }

  /** What this site has sent against its provider's plan; null when nothing measures it. */
  async sendingUsage(): Promise<IEmailSendingUsage | null> {
    return this.meter ? this.meter.usage() : null;
  }

  /** Wraps a driver, or returns it untouched when there is nothing to enforce against. */
  static wrap(driver: IEmailDriver, db: any, meter: EmailSendingMeter | null = null): IEmailDriver { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!driver || !db) return driver;
    return new SuppressedEmailDriver(driver, db, meter);
  }
}
