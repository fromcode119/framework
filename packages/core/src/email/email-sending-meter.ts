import { SystemConstants } from '@core/constants/system.constants';
import { EmailLogStatus } from '@core/email/enums/email-log-status.enum';
import { EmailSendingLimit } from '@core/email/email-sending-limit';
import { EmailSendingLimitReachedError } from '@core/email/email-sending-limit-reached-error';
import { IEmailSendingUsage } from '@core/email/interfaces/email-sending-usage.interface';

/**
 * Counts what this scope's mail server accepted, from the email log, against the limit on its Email
 * integration. The window always runs back from now: a provider that counts by calendar day can only be
 * stricter for less time, so this never lets more through than either way of counting allows.
 */
export class EmailSendingMeter {
  /** The period shown when no limit, and so no period, is set. */
  static readonly DISPLAY_HOURS = 24;
  private static readonly HOUR_MS = 3_600_000;
  /** A bounce or a complaint arrives after the server accepted the email, so it was counted there too. */
  private static readonly ACCEPTED = [EmailLogStatus.SENT, EmailLogStatus.BOUNCED, EmailLogStatus.COMPLAINED].map((status) => status.value);

  constructor(
    private readonly db: any, // eslint-disable-line @typescript-eslint/no-explicit-any
    private readonly resolveEmailConfigs: () => Promise<Array<{ config?: Record<string, any> }>>, // eslint-disable-line @typescript-eslint/no-explicit-any
  ) {}

  async usage(): Promise<IEmailSendingUsage> {
    const limit = await this.limit();
    const hours = limit?.hours ?? EmailSendingMeter.DISPLAY_HOURS;
    const used = await this.accepted(hours);
    return {
      used,
      hours,
      limit: limit?.limit ?? null,
      reserved: limit?.reserved ?? 0,
      optionalLeft: limit ? Math.max(limit.optionalLimit - used, 0) : null,
    };
  }

  /** Refuses `count` optional emails when they would use the part of the plan kept for essential mail. */
  async assertOptional(count: number): Promise<void> {
    const limit = await this.limit();
    if (!limit) return;
    const used = await this.accepted(limit.hours);
    if (used + count > limit.optionalLimit) throw new EmailSendingLimitReachedError(used, limit.optionalLimit, limit.hours);
  }

  /** Several enabled providers each send every email, so the tightest plan is the one that counts. */
  private async limit(): Promise<EmailSendingLimit | null> {
    const limits = (await this.resolveEmailConfigs())
      .map((entry) => EmailSendingLimit.of(entry?.config))
      .filter((entry): entry is EmailSendingLimit => entry !== null);
    return limits.sort((a, b) => a.optionalLimit / a.hours - b.optionalLimit / b.hours)[0] ?? null;
  }

  private async accepted(hours: number): Promise<number> {
    const since = new Date(Date.now() - hours * EmailSendingMeter.HOUR_MS);
    const groups: Array<Record<string, unknown>> = await this.db.groupCount(SystemConstants.TABLE.EMAIL_LOG, {
      where: { created_at: { gte: since } },
      groupBy: ['status'],
    });
    return groups
      .filter((group) => EmailSendingMeter.ACCEPTED.includes(String(group.status)))
      .reduce((total, group) => total + Number(group.count || 0), 0);
  }
}
