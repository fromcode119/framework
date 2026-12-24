/**
 * The `context.sms` surface of {@link PluginContext}: for a plugin that PROVIDES text messages.
 *
 * Plugins that text people news or offers do not use this — they call `context.notifications.notifyPerson`,
 * which checks the person's consent first; `send` is only for a message about the recipient's own business
 * with the site. The rest of this surface is for the provider (a Twilio or Vonage plugin):
 * it registers itself so a site can choose it under Settings → Integrations → Text messages, and it
 * reports the people who replied STOP.
 */
export interface IPluginContextSms {
  /**
   * Offer this plugin as a text-message provider. `fields` are the settings a site fills in (account
   * id, secret, sender) in the integration settings' field format; `send` receives those settings —
   * secrets decrypted — and one message, and resolves with the provider's message id.
   */
  registerProvider(provider: {
    key: string;
    label: string;
    description?: string;
    fields?: unknown[];
    send(config: Record<string, unknown>, message: { to: string; body: string }): Promise<{ id: string }>;
  }): void;

  /** Someone at `phone` replied STOP: every agreement to text that number on this site is withdrawn. */
  optOut(phone: string): Promise<{ withdrawn: number }>;

  /**
   * One text to someone who gave this site their number to be contacted about a job, booking or bill of THEIRS —
   * never an offer: news and offers go through `context.notifications.notifyPerson`, which checks the person's
   * consent. `to` is international (`+44…`). `sent` is false when the number is not one or no provider is set up.
   */
  send(message: { to: string; body: string }): Promise<{ sent: boolean }>;

  /** Whether this site has a text-message provider set up. */
  status(): Promise<{ configured: boolean }>;

  /**
   * The site's saved settings for its text-message provider — secrets included — but only when that
   * provider is THIS plugin's; null otherwise. For checking that a callback (a STOP reply, a delivery
   * report) really came from the provider, with the same credentials the messages are sent with.
   */
  activeSettings(): Promise<{ provider: string; config: Record<string, unknown> } | null>;
}
