import { IEmailDriver } from '@fromcode119/email';
import { IEmailCategory } from '@core/email/interfaces/email-category.interface';
import { IEmailTemplateDescriptor } from '@core/email/interfaces/email-template-descriptor.interface';
import { IPluginContextEmailInbox } from '@core/plugin/interfaces/plugin-context-email-inbox.interface';

/**
 * What a plugin's `context.email` actually is: the platform mailer (`send`), the do-not-email list the
 * suppressing driver exposes, and the additions `EmailContextProxy` puts in front of it.
 *
 * It was declared as the bare `IEmailDriver`, whose contract is `send` alone — so every plugin calling
 * `logoUrl`, `isSuppressed`, `registerCategory` or `buildPreferencesUrl` (all real, all documented) was
 * reported as a type error, and those errors made up part of every plugin's type-check baseline.
 */
export interface IPluginContextEmail extends IEmailDriver {
  /** True when the address opted out of this category (or of all mail). */
  isSuppressed(address: string, category?: string): Promise<boolean>;
  /**
   * How many emails in a stream (a campaign, a reminder) this site may still send now under its provider's
   * plan; null when no limit is set. At 0, stop and go on later: `send` refuses such mail until there is room.
   */
  sendingRoom(): Promise<number | null>;
  suppress(address: string, category?: string, source?: string): Promise<void>;
  unsuppress(address: string, category?: string): Promise<void>;
  /** Declare an opt-outable stream this plugin sends; call in `onInit`. */
  registerCategory(category: Omit<IEmailCategory, 'pluginSlug'>): void;
  listCategories(): IEmailCategory[];
  /**
   * Declare one kind of email this plugin sends, for the email catalog: its name, WHEN it goes out,
   * example data, and the method on this plugin's API that renders it. Call in `onInit`; then pass
   * `template: '<key>'` with every `send` of that email.
   */
  registerTemplate(template: IEmailTemplateDescriptor): void;
  /** The signed preferences/unsubscribe link for one address on this site; '' when it cannot be built. */
  buildPreferencesUrl(address: string): Promise<string>;
  /** The site's email logo as an absolute URL, or '' when the site has none. */
  logoUrl(): Promise<string>;
  /** Read new mail from an IMAP mailbox; needs the `network` capability as well as `email`. */
  inbox: IPluginContextEmailInbox;
}
