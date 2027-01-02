import nodemailer, { Transporter } from 'nodemailer';
import { IEmailDriver } from '@email/interfaces/email-driver.interface';
import { IEmailOptions } from '@email/interfaces/email-options.interface';

export class SMTPDriver implements IEmailDriver {
  private static readonly MAX_CONNECTIONS = 2;
  private static readonly MAX_MESSAGES_PER_CONNECTION = 100;

  /** "Service not available, closing transmission channel". */
  private static readonly CLOSING = 421;

  private transporter: Transporter;

  /**
   * The provider's configured sender, used when the caller names none. Without it a plugin message
   * carried no From at all, and nodemailer then takes the envelope sender from `Reply-To` — so a
   * form notification replying to the visitor was submitted AS the visitor, and the mail server
   * refused it (553 "Sender address rejected: not owned by user").
   */
  private readonly defaultFrom: string;

  constructor(config: {
    host: string;
    port: number;
    secure?: boolean;
    auth: {
      user: string;
      pass: string;
    };
    from?: string;
    /** The bounce mailbox, for the platform's bounce reader — not a transport option. */
    bounce?: unknown;
    /** The plan's sending limit, for the platform's sending meter — not a transport option. */
    sendingLimit?: unknown;
  }) {
    const { from, bounce: _bounce, sendingLimit: _sendingLimit, ...transport } = config; // eslint-disable-line @typescript-eslint/no-unused-vars
    this.defaultFrom = from || '';
    // One pooled connection reused across messages. Without the pool every message opened its own
    // connection and logged in again, so a campaign of a hundred emails was a hundred logins in a
    // few minutes — and Gmail refuses further logins after about sixty ("454 Too many login attempts"),
    // failing the rest of the campaign.
    this.transporter = nodemailer.createTransport({
      ...transport,
      pool: true,
      maxConnections: SMTPDriver.MAX_CONNECTIONS,
      maxMessages: SMTPDriver.MAX_MESSAGES_PER_CONNECTION,
    });
  }

  /**
   * A provider closes a connection that sat idle and says so only when the next message starts on it
   * (421 to MAIL FROM). Nothing was accepted yet, so the message goes again at once on a new connection
   * and cannot arrive twice. Every pooled connection may be that old, hence one more try for each.
   */
  async send(options: IEmailOptions): Promise<any> {
    for (let closed = 0; ; closed += 1) {
      try {
        return await this.deliver(options);
      } catch (error) {
        if (closed >= SMTPDriver.MAX_CONNECTIONS || !SMTPDriver.closedBeforeMessage(error)) throw error;
      }
    }
  }

  private static closedBeforeMessage(error: unknown): boolean {
    const failure = (error ?? {}) as { command?: unknown; responseCode?: unknown };
    return failure.command === 'MAIL FROM' && failure.responseCode === SMTPDriver.CLOSING;
  }

  private async deliver(options: IEmailOptions): Promise<any> {
    return this.transporter.sendMail({
      from: options.from || this.defaultFrom || undefined,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
      // Without this the header was accepted by the caller and silently dropped here — a field nothing
      // reads. `List-Unsubscribe` only works as a real header.
      headers: options.headers,
    });
  }
}
