import { IEmailOptions } from '@fromcode119/email';
import { Logger } from '@core/logging';
import { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';
import { PluginsManagerResolver } from '@core/plugin/plugins-manager-resolver';

/**
 * Lets whichever extension offers the `email.tracking` capability prepare each outgoing message for
 * open/click counting. The framework only asks WHAT it needs: it does not name the extension, keep any
 * count itself, or know what the extension does to the message — it hands over one recipient's copy
 * and sends what comes back.
 *
 * Never decides the email's fate: no provider, a provider that is switched off for this site, or one
 * that throws, all mean the message goes out exactly as written. Credential-bearing mail
 * (`sensitive`) is never offered at all.
 */
export class EmailTrackingBridge {
  static readonly CAPABILITY = 'email.tracking';
  /** The method the provider exposes on its plugin API; takes {@link IEmailTrackingRequest}. */
  static readonly METHOD = 'trackEmail';
  private static readonly logger = new Logger({ namespace: 'email-tracking' });

  /** True when a message like this should be offered for tracking at all. */
  static applies(options: IEmailOptions): boolean {
    return !options.sensitive && typeof options.html === 'string' && options.html.length > 0
      && !!CapabilityProviderRegistry.oneOf(EmailTrackingBridge.CAPABILITY);
  }

  /** The recipient's own copy of the body, or null when it should be sent as it is. */
  static async htmlFor(manager: { plugins: unknown }, options: IEmailOptions, recipient: string): Promise<string | null> {
    const provider = CapabilityProviderRegistry.oneOf(EmailTrackingBridge.CAPABILITY);
    if (!provider?.namespace) return null;
    try {
      const api: any = new PluginsManagerResolver(manager.plugins as any).resolve(provider.namespace, provider.slug);
      if (!api || typeof api[EmailTrackingBridge.METHOD] !== 'function') return null;
      const answer = await api[EmailTrackingBridge.METHOD]({
        to: recipient,
        subject: options.subject,
        html: options.html,
        sender: options.sender ?? '',
        template: options.template ?? '',
        category: options.category ?? '',
      });
      return typeof answer?.html === 'string' && answer.html ? answer.html : null;
    } catch (error) {
      EmailTrackingBridge.logger.warn(`Sent to ${recipient} without tracking: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }
}
