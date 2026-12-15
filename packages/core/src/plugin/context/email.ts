import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { IEmailCategory } from '@core/email/interfaces/email-category.interface';
import { ApplicationUrlUtils } from '@core/utils/application-url-utils';
import { EmailPreferencesTokenService } from '@core/email/email-preferences-token-service';
import { EmailLogoUrl } from '@core/email/email-logo-url';
import { SystemConstants } from '@core/constants/system.constants';
import { AppPathConstants } from '@core/constants/app-path.constants';
import { MetaContextProxy } from '@core/plugin/context/meta';
import { SigningSecretService } from '@core/security/signing-secret-service';
import { SiteBaseUrl } from '@core/tenant/site-base-url';
import { PluginInbox } from '@core/email/plugin-inbox';
import { EmailTemplateRegistry } from '@core/email/email-template-registry';
import { IEmailTemplateDescriptor } from '@core/email/interfaces/email-template-descriptor.interface';
import { PluginsManagerResolver } from '@core/plugin/plugins-manager-resolver';
import { IEmailOptions, IInboxAccount, IInboxFetchOptions } from '@fromcode119/email';
import { EmailTrackingBridge } from '@core/email/email-tracking-bridge';

/**
 * `context.email` — the mail driver, plus the ability to DECLARE an opt-outable stream.
 *
 * This used to hand back `manager.integrations.email` directly, which is a transport: it can send, and
 * it can suppress an address, but it has no idea what streams exist. `registerCategory` is what turns a
 * private string constant (`'review-invitation'`) into something a preferences screen can enumerate and
 * name, without that screen having to know which plugins exist.
 *
 * The driver's own members a plugin may call are listed by name — `send`, `suppress`, `isSuppressed`, `sendingRoom` —
 * and nothing else of the driver is reachable.
 */
export class EmailContextProxy {
  /** The framework-owned preferences page. Kept here so no plugin hardcodes the path. */
  private static readonly PREFERENCES_PATH = AppPathConstants.FRONTEND.EMAIL_PREFERENCES;

  /**
   * `activeThemeSlug` is the plugin's own `paths.resolveActiveThemeSlug` — the theme this request's
   * site renders with, answered the same way wherever the plugin runs.
   */
  static createEmailProxy(
    plugin: ILoadedPlugin,
    manager: IPluginManagerInterface,
    activeThemeSlug: () => Promise<string | null>,
    /** The same gate `context.fetch` passes: the `network` capability and the site's environment. */
    assertNetwork: (target: string) => Promise<void> = async () => { throw new Error('network is not available here'); },
  ): any {
    const driver = (manager as any).integrations?.email;
    const slug = String(plugin?.manifest?.slug || '').trim();

    const additions: Record<string, unknown> = {
      /**
       * Re-subscribe an address to a stream THIS plugin declared — after the person opted back in.
       *
       * Forwarded untouched, as it was, any plugin could lift any opt-out — every other plugin's stream,
       * or with no category the address's global one — and mail people who had unsubscribed.
       */
      unsuppress: async (address: string, category?: string) => {
        const key = String(category ?? '').trim();
        if (!key || (manager as any).emailCategories?.ownerOf(key) !== slug) {
          throw new Error(`context.email.unsuppress refused: "${key || '(all mail)'}" is not a stream plugin "${slug}" declared.`);
        }
        return driver.unsuppress(address, key);
      },
      /**
       * Read new mail from an IMAP mailbox (a helpdesk's support address). The plugin keeps the account
       * and the last UID it has seen; the host connects — public addresses and IMAP ports only — and
       * hands back the messages. See {@link PluginInbox}.
       */
      inbox: {
        fetch: (account: IInboxAccount, options?: IInboxFetchOptions) => PluginInbox.fetch(account, options ?? {}, assertNetwork),
      },
      /**
       * Declare a stream this plugin sends that a person may switch off. Call it in `onInit` — the
       * registry is in-memory, so it is rebuilt on every boot from whatever is actually installed and
       * cannot drift into listing a stream from an uninstalled plugin.
       */
      registerCategory: (category: Omit<IEmailCategory, 'pluginSlug'>) => {
        (manager as any).emailCategories?.register({ ...category, pluginSlug: slug });
      },
      /**
       * Declare one kind of email this plugin sends, for the email catalog. Data only: the render
       * method is NAMED and called back through the plugin manager's own API resolver, as personal-data
       * sources are, so the declaration crosses to an isolated plugin unchanged.
       */
      registerTemplate: (template: IEmailTemplateDescriptor) => {
        const namespace = String(plugin?.manifest?.namespace || '').trim();
        EmailTemplateRegistry.register(slug, template, async (data) => {
          const api: any = new PluginsManagerResolver(manager.plugins as any).resolve(namespace, slug);
          if (!api) throw new Error(`${slug} is not reachable (inactive, or not enabled for this site), so its email could not be drawn`);
          if (typeof api[template.method] !== 'function') throw new Error(`${slug} does not expose ${template.method}`);
          return api[template.method]({ key: template.key, data });
        });
      },
      /** Every declared stream. The account preferences screen is the caller that matters. */
      listCategories: (): IEmailCategory[] => (manager as any).emailCategories?.list() ?? [],

      /**
       * The global preferences link for one address — what a mailing puts in its footer and its
       * `List-Unsubscribe` header.
       *
       * The FRAMEWORK mints it, not the plugin, and that is the whole point. The token is signed with
       * the install's root secret; handing plugins the ability to mint one would mean any plugin could
       * forge a link for any address. A plugin supplies the address and gets back a URL, exactly as it
       * supplies a message to `notifications.notifyAdmins` and never resolves recipients itself.
       *
       * Returns `''` when the frontend URL is not configured or no signing key can be resolved — an
       * empty string, never a guessed host and never an unsigned link. Callers omit the footer.
       */
      buildPreferencesUrl: async (address: string): Promise<string> => {
        const normalized = String(address || '').trim();
        if (!normalized) return '';
        try {
          const secret = await SigningSecretService.signingKey(
            MetaContextProxy.createMetaProxy(manager),
            EmailPreferencesTokenService.PURPOSE,
          );
          const token = EmailPreferencesTokenService.generate(normalized, secret);
          // THIS SITE's frontend: the platform host carries no tenant, so the page would 404 there.
          const base = await SiteBaseUrl.forCurrentSite(ApplicationUrlUtils.FRONTEND_APP);
          const path = ApplicationUrlUtils.joinApiPath(base, EmailContextProxy.PREFERENCES_PATH);
          return `${path}?token=${encodeURIComponent(token)}`;
        } catch {
          // No signing key means no link. A mailing without a preferences footer is a smaller problem
          // than one carrying a link that cannot be verified.
          return '';
        }
      },

      /**
       * The site's email logo (Settings → General → Email logo) as an absolute URL on the site's own
       * host, for the top of the plugin's HTML template — or `''` when the site has none, in which case
       * the template shows no logo. The same logo the framework's own emails carry, so a site's mail is
       * branded once, not once per plugin.
       */
      logoUrl: async (): Promise<string> => {
        const setting = await MetaContextProxy.createMetaProxy(manager).get(SystemConstants.META_KEY.EMAIL_LOGO);
        return EmailLogoUrl.resolve(manager.db, setting, activeThemeSlug);
      },
    };

    // An explicit member list, never the driver itself. The driver is an object graph — it holds the
    // database handle its suppression list uses — and a plugin's remote calls walk properties, so
    // forwarding "everything else" handed every plugin with `email` whatever the driver happened to hold.
    return {
      ...additions,
      // The sender is the platform's to state: whatever a plugin puts there is replaced by its own slug.
      // A template is named by the plugin and recorded under its slug, so one plugin's key never files
      // mail under another's.
      send: async (options: Record<string, unknown>) => {
        const stamped = {
          ...(options ?? {}),
          sender: slug,
          // Only the platform may say mail in a stream is not optional.
          essential: undefined,
          template: options?.template ? EmailTemplateRegistry.idOf(slug, String(options.template)) : undefined,
        } as unknown as IEmailOptions;
        if (!EmailTrackingBridge.applies(stamped)) return driver.send(stamped);
        // Tracking is per person, so each recipient gets their own copy — only when something tracks.
        // A caller may pass one string holding several addresses ("a@x.test, b@x.test"), which the transport accepts.
        const addresses = (Array.isArray(stamped.to) ? stamped.to : [stamped.to]).flatMap((entry) => String(entry ?? '').split(/[,;]/)).map((entry) => entry.trim()).filter(Boolean);
        const results: unknown[] = [];
        for (const address of addresses) {
          const suppressed = await driver.isSuppressed(address, stamped.category);
          const html = suppressed ? null : await EmailTrackingBridge.htmlFor(manager, stamped, address);
          results.push(await driver.send({ ...stamped, to: address, ...(html ? { html } : {}) }));
        }
        return results.length === 1 ? results[0] : results;
      },
      suppress: (address: string, category?: string) => driver.suppress(address, category),
      isSuppressed: (address: string, category?: string) => driver.isSuppressed(address, category),
      sendingRoom: async (): Promise<number | null> => (await driver.sendingUsage())?.optionalLeft ?? null,
    };
  }
}
