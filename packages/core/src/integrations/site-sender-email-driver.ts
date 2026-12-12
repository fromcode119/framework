import { IEmailDriver } from '@email/interfaces/email-driver.interface';
import { IEmailOptions } from '@email/interfaces/email-options.interface';
import { FrameworkEmailSender } from '@core/email/framework-email-sender';

/**
 * The platform's mail server, sending for ONE site under that site's own From.
 *
 * A site that sends through the platform's server used to go out as the platform's mailbox on every
 * message — its password resets, its form replies — because the server's own sender is what every
 * caller passes, or what the server falls back to when a caller passes none. When the site names its
 * own sender (`email_platform_from`), this puts it on exactly those messages: no From at all, or the
 * platform's own address. A From the caller chose deliberately is left alone.
 */
export class SiteSenderEmailDriver implements IEmailDriver {
  constructor(
    private readonly inner: IEmailDriver,
    private readonly platformAddress: string,
    private readonly site: FrameworkEmailSender,
  ) {}

  async send(options: IEmailOptions): Promise<unknown> {
    return this.inner.send({ ...options, from: this.fromFor(options.from) });
  }

  private fromFor(from: string | undefined): string {
    if (!from) return this.site.identity;
    const address = FrameworkEmailSender.addressOf(from);
    if (!address || address !== this.platformAddress.trim().toLowerCase()) return from;
    // The caller's own display name (the site's name on framework mail) unless the setting names one.
    const name = this.site.name || FrameworkEmailSender.parse(from)?.name || '';
    return new FrameworkEmailSender(this.site.address, name).identity;
  }
}
