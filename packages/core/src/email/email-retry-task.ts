import { SystemConstants } from '@core/constants/system.constants';
import { EmailDeliveryBell } from '@core/email/email-delivery-bell';
import { EmailLogStatus } from '@core/email/enums/email-log-status.enum';
import { Logger } from '@core/logging';

/**
 * Sends essential mail again after a temporary failure, and tells the administrators when it gives up or
 * when campaigns are paused by the sending limit. Runs once per site, inside that site's scope.
 */
export class EmailRetryTask {
  static readonly NAME = 'system-email-retry';
  static readonly SCHEDULE = '*/5 * * * *';
  private static readonly BATCH = 50;
  private static readonly HOUR_MS = 3_600_000;
  private static readonly logger = new Logger({ namespace: 'email-retry' });

  constructor(private readonly manager: any, private readonly bell = new EmailDeliveryBell(manager)) {} // eslint-disable-line @typescript-eslint/no-explicit-any

  async run(): Promise<void> {
    const due: any[] = await this.manager.db.find(SystemConstants.TABLE.EMAIL_LOG, { // eslint-disable-line @typescript-eslint/no-explicit-any
      where: { status: EmailLogStatus.RETRYING.value, retry_at: { lte: new Date() } },
      orderBy: { id: 'asc' },
      limit: EmailRetryTask.BATCH,
    });
    for (const row of due) {
      const outcome = await this.manager.integrations.email.retry(row);
      if (outcome?.gaveUp) {
        await this.ring(EmailDeliveryBell.NOT_DELIVERED, { address: row.to_address, subject: row.subject, attempts: outcome.attempts, reason: outcome.reason });
      }
    }
    await this.warnWhenPaused();
  }

  /** Once per period of the plan, not once per run. */
  private async warnWhenPaused(): Promise<void> {
    const usage = await this.manager.integrations.email.sendingUsage();
    if (!usage || usage.optionalLeft !== 0) return;
    const key = SystemConstants.META_KEY.EMAIL_LIMIT_WARNED_AT;
    const row = await this.manager.db.findOne(SystemConstants.TABLE.META, { key });
    if (row && Date.now() - new Date(String(row.value)).getTime() < usage.hours * EmailRetryTask.HOUR_MS) return;
    // Stamped only once the bell rang: a notice that failed is tried again by the next run.
    if (!(await this.ring(EmailDeliveryBell.LIMIT_NEAR, { ...usage }))) return;
    const value = new Date().toISOString();
    if (row) await this.manager.db.update(SystemConstants.TABLE.META, { key }, { value });
    else await this.manager.db.insert(SystemConstants.TABLE.META, { key, value });
  }

  private async ring(template: string, data: Record<string, unknown>): Promise<boolean> {
    try {
      await this.bell.ring(template, data);
      return true;
    } catch (error) {
      EmailRetryTask.logger.warn(`Could not notify the administrators: ${String(error)}`);
      return false;
    }
  }
}
