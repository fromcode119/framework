import { Logger } from '@core/logging';
import { EmailSendingLimit } from '@core/email/email-sending-limit';
import { FrameworkEmailSender } from '@core/email/framework-email-sender';

export class EmailGateway {
  private static readonly logger = new Logger({ namespace: 'EmailGateway' });

  static normalizeSmtpConfig(input: Record<string, any>) {
    const auth = input?.auth && typeof input.auth === 'object' ? input.auth : {};
    const user = String(input?.user ?? auth.user ?? '').trim();
    const pass = String(input?.pass ?? auth.pass ?? '').trim();
    // The From Address / From Name on the same screen. Plugin mail names no sender of its own, so
    // this is what it is sent as; blank stays blank (no invented sender).
    const sender = new FrameworkEmailSender(String(input?.fromAddress || ''), String(input?.fromName || ''));
    // Runs twice: the registry normalizes, then the provider's `create` normalizes that result again.
    // The second pass has only `from`, so without this it dropped the sender the first pass set.
    const from = sender.isConfigured ? sender.identity : String(input?.from || '').trim();
    const limit = EmailSendingLimit.of(input);
    return {
      host: String(input?.host || ''),
      port: Number(input?.port) || 587,
      secure: Boolean(input?.secure),
      ...(user || pass
        ? {
            auth: {
              user,
              pass,
            },
          }
        : {}),
      ...(from ? { from } : {}),
      // The bounce mailbox rides along for the bounce-reading job; the SMTP driver drops it. The second
      // normalizing pass sees it already folded, so it keeps the folded form.
      ...(EmailGateway.bounceOf(input) ? { bounce: EmailGateway.bounceOf(input) } : {}),
      // The plan's sending limit rides along the same way, for the sending meter.
      ...(limit ? { sendingLimit: { limit: limit.limit, hours: limit.hours, reserved: limit.reserved } } : {}),
    };
  }

  /** The bounce mailbox from the Email integration's fields, or `null` when no host is set. */
  static bounceOf(input: Record<string, any>): { host: string; port: number; user: string; password: string } | null {
    if (input?.bounce && typeof input.bounce === 'object' && String(input.bounce.host || '').trim()) return input.bounce;
    const host = String(input?.bounceHost || '').trim();
    if (!host) return null;
    // "Sign in as the SMTP account": the mailbox that sends is the one the bounces come back to.
    const auth = input?.auth && typeof input.auth === 'object' ? input.auth : {};
    // Only to a host of the SMTP server's own domain (smtp.gmail.com → imap.gmail.com): pointing the IMAP
    // host elsewhere must never hand that server the sending account's password.
    const sender = (input?.bounceUseSender === true || input?.bounceUseSender === 'true') && EmailGateway.sameDomain(host, String(input?.host || ''));
    const user = sender ? input?.user ?? auth.user : input?.bounceUser;
    const password = sender ? input?.pass ?? auth.pass : input?.bouncePass;
    return { host, port: Number(input?.bouncePort) || 0, user: String(user || '').trim(), password: String(password || '') };
  }

  /**
   * The bounce host is the SMTP server's sibling: the same host, or one that differs only in its first label
   * (smtp.gmail.com → imap.gmail.com). No guessing at registrable domains, which a shared suffix (github.io)
   * would defeat; an IP literal never qualifies.
   */
  private static sameDomain(a: string, b: string): boolean {
    const labels = (host: string): string[] => host.trim().toLowerCase().replace(/\.$/, '').split('.').filter(Boolean);
    const left = labels(a);
    const right = labels(b);
    if (left.length < 3 || right.length !== left.length) return false;
    if ([a, b].some((host) => /^[\d.]+$/.test(host.trim()) || host.includes(':') || host.includes('/') || host.includes('@'))) return false;
    return left.slice(1).join('.') === right.slice(1).join('.');
  }

  static resolveEmailFromEnv() {
    const configuredProvider = String(process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
    const requestedProvider = configuredProvider || (process.env.SMTP_HOST ? 'smtp' : 'mock');

    if (!['smtp', 'mock'].includes(requestedProvider)) {
      EmailGateway.logger.warn(
        `Email provider "${requestedProvider}" is not implemented. Falling back to "mock".`
      );
      return { provider: 'mock', config: {} };
    }

    if (requestedProvider === 'smtp' && !process.env.SMTP_HOST) {
      EmailGateway.logger.warn('EMAIL_PROVIDER is "smtp" but SMTP_HOST is missing. Falling back to "mock".');
      return { provider: 'mock', config: {} };
    }

    if (requestedProvider === 'smtp') {
      return {
        provider: 'smtp',
        config: {
          host: process.env.SMTP_HOST,
          port: Number(process.env.SMTP_PORT) || 587,
          secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
          user: process.env.SMTP_USER || '',
          pass: process.env.SMTP_PASS || '',
          fromAddress: process.env.EMAIL_FROM || process.env.SMTP_FROM || '',
          fromName: process.env.EMAIL_FROM_NAME || '',
        }
      };
    }

    return { provider: 'mock', config: {} };
  }
}