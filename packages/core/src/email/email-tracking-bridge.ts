import { IEmailOptions } from '@fromcode119/email';
import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { Logger } from '@core/logging';
import { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';
import { PluginsManagerResolver } from '@core/plugin/plugins-manager-resolver';

/**
 * Lets whichever extension offers the `email.tracking` capability prepare each outgoing message for
 * open/click counting. The framework only asks WHAT it needs: it does not name the extension, keep any
 * count itself, or know what the extension does to the message — it hands over one recipient's copy
 * and sends what comes back.
 *
 * A provider sees every non-credential message in full and may rewrite it, so a plugin does not get
 * the role by registering: its manifest must also declare the `email` capability, which the operator
 * approves for it in the Plugins screen. Without it the provider is ignored.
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

  /** Whether the provider's own manifest asks for, and so was approved for, the `email` capability. */
  private static mayTrack(plugins: unknown, slug: string): boolean {
    for (const plugin of (plugins as Map<string, ILoadedPlugin>).values()) {
      if (plugin?.manifest?.slug !== slug) continue;
      return (plugin.manifest.capabilities ?? []).some((entry) => String(entry).trim().toLowerCase() === 'email');
    }
    return false;
  }

  /** The recipient's own copy of the body, or null when it should be sent as it is. */
  static async htmlFor(manager: { plugins: unknown }, options: IEmailOptions, recipient: string): Promise<string | null> {
    const provider = CapabilityProviderRegistry.oneOf(EmailTrackingBridge.CAPABILITY);
    if (!provider?.namespace || !EmailTrackingBridge.mayTrack(manager.plugins, provider.slug)) return null;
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
