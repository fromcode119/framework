import { LocalPathUtils } from '@fromcode119/core/client';
import { SignupFieldMode } from '@fromcode119/core/client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { bound } from '@fromcode119/react-class-components';
import { ContextBridge } from '@fromcode119/react';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminSystemSettingsClient } from '@/lib/settings/admin-system-settings-client';
import { GeneralSettingsPageState } from '@/app/settings/general/page-state.client';
import { GeneralSignupEmailCard } from '@/app/settings/general/general-signup-email-card';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Reading the general settings, writing them back, and proving the telemetry address works.
 *
 * The payload is BUILT from the declared key lists rather than from whatever happens to be on the
 * form, so a field removed from the screen stops being written instead of being written as blank.
 */
export abstract class GeneralSettingsPageActions extends GeneralSettingsPageState {
  /**
   * The payload as it was read back — what a save compares against. Only keys whose value differs
   * are sent: a site that never set a key shows it blank, and PUTting that blank stored an empty row
   * that then hid the platform's value (the notification address, the sign-in switches, the sign-up
   * copy) from that site. Security settings had the same bug.
   */
  private loadedPayload: Record<string, unknown> = {};
  /** The form as it was read back, which Discard puts back. */
  private loadedSettings: Record<string, any> | null = null;

  /** The keys this scope edits AND may write — the same filter a save applies. */
  private sendable(payload: Record<string, unknown>): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(payload).filter(([key]) => this.platformLocks.shown(key) && this.platformLocks.writable(key)),
    );
  }

  /** Whether anything a save would send differs from what was read: the save bar's question. */
  protected get isDirty(): boolean {
    if (!this.settings) return false;
    const sendable = this.sendable(GeneralSettingsPageActions.buildPayload(this.settings));
    return Object.entries(sendable).some(([key, value]) => JSON.stringify(value) !== JSON.stringify(this.loadedPayload[key]));
  }

  @bound
  discardChanges(): void {
    if (this.loadedSettings) this.settings = { ...this.loadedSettings };
  }

  protected async loadSettings(): Promise<void> {
    this.loadError = null;
    try {
      const response = await AdminSystemSettingsClient.getAll();
      this.settings = GeneralSettingsPageActions.mapResponse(response);
      this.loadedPayload = GeneralSettingsPageActions.buildPayload(this.settings);
      this.loadedSettings = this.settings;
    } catch (err: any) {
      this.settings = null;
      this.loadError = err?.message || AdminI18n.t('settings.general.theSystemSettingsRequestFailed');
    } finally {
      this.isLoading = false;
    }
  }

  /** Build the form state from the response ALONE — an absent key stays absent, it is not invented. */
  protected static mapResponse(response: Record<string, any>): Record<string, any> {
    const source = response || {};
    const mapped: Record<string, any> = { domain_aliases: GeneralSettingsPageActions.parseAliases(source.domain_aliases) };
    GeneralSettingsPageState.TEXT_KEYS.forEach((key) => {
      mapped[key] = source[key] ?? '';
    });
    GeneralSettingsPageState.BOOLEAN_KEYS.forEach((key) => {
      mapped[key] = source[key] === true || source[key] === 'true';
    });
    return mapped;
  }

  /** The full field set this screen owns, serialized. WHICH of these actually go is `handleSave`'s call. */
  protected static buildPayload(settings: Record<string, any>): Record<string, unknown> {
    return {
      platform_name: String(settings.platform_name ?? '').trim(),
      email_logo: String(settings.email_logo ?? '').trim(),
      site_icon: String(settings.site_icon ?? '').trim(),
      admin_search_indexing: Boolean(settings.admin_search_indexing),
      site_environment: String(settings.site_environment ?? '').trim(),
      site_search_indexing: Boolean(settings.site_search_indexing),
      email_notifications: Boolean(settings.email_notifications),
      notification_email: String(settings.notification_email ?? '').trim(),
      notification_email_cc: String(settings.notification_email_cc ?? '').trim(),
      account_section_order: String(settings.account_section_order ?? '').split(',').map((key) => key.trim()).filter(Boolean).join(', '),
      account_sections_hidden: String(settings.account_sections_hidden ?? '').split(',').map((key) => key.trim()).filter(Boolean).join(', '),
      signup_page_path: GeneralSettingsPageActions.sitePath(settings.signup_page_path),
      signup_phone_field: SignupFieldMode.of(settings.signup_phone_field),
      signup_birth_date_field: SignupFieldMode.of(settings.signup_birth_date_field),
      signup_page_logo: String(settings.signup_page_logo ?? '').trim(),
      signup_page_images: String(settings.signup_page_images ?? '').trim(),
      frontend_url: String(settings.frontend_url ?? '').trim(),
      admin_url: String(settings.admin_url ?? '').trim(),
      api_url: String(settings.api_url ?? '').trim(),
      site_url: String(settings.site_url ?? '').trim(),
      marketplace_url: String(settings.marketplace_url ?? '').trim(),
      framework_repository: String(settings.framework_repository ?? '').trim(),
      sources_workspace_root: String(settings.sources_workspace_root ?? '').trim(),
      sources_build_unverified_commits: Boolean(settings.sources_build_unverified_commits),
      sources_keep_builds: String(settings.sources_keep_builds ?? '').trim(),
      sources_check_interval_minutes: String(settings.sources_check_interval_minutes ?? '').trim(),
      domain_aliases: JSON.stringify(Array.isArray(settings.domain_aliases) ? settings.domain_aliases : []),
      timezone: String(settings.timezone ?? '').trim(),
      ssr_renderer: String(settings.ssr_renderer ?? '').trim(),
      frontend_auth_enabled: Boolean(settings.frontend_auth_enabled),
      frontend_registration_enabled: Boolean(settings.frontend_registration_enabled),
      app_auth_enabled: Boolean(settings.app_auth_enabled),
      app_registration_enabled: Boolean(settings.app_registration_enabled),
      app_anonymous_enabled: Boolean(settings.app_anonymous_enabled),
      signup_email_branded: Boolean(settings.signup_email_branded),
      usage_report_enabled: Boolean(settings.usage_report_enabled),
      usage_report_answered: String(settings.usage_report_answered ?? '').trim(),
      usage_report_url: String(settings.usage_report_url ?? '').trim(),
      ...Object.fromEntries(GeneralSignupEmailCard.COPY_ROWS.map((row) => [row.key, String(settings[row.key] ?? '').trim()])),
      [GeneralSignupEmailCard.ACCENT_KEY]: String(settings[GeneralSignupEmailCard.ACCENT_KEY] ?? '').trim(),
    };
  }

  /** A page address typed without its leading slash still means that page. */
  protected static sitePath(value: unknown): string {
    const path = String(value ?? '').trim();
    return !path || path.startsWith('/') || path.includes(':') ? path : `/${path}`;
  }

  protected static parseAliases(value: unknown): string[] {
    if (Array.isArray(value)) return value as string[];
    try {
      const parsed = JSON.parse(String(value ?? ''));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  protected get registerSettings(): (settings: Record<string, any>) => void {
    const plugins = this.runtime?.plugins;
    if (plugins?.registerSettings) return plugins.registerSettings.bind(plugins);
    return ContextBridge.registerSettings.bind(ContextBridge);
  }

  @bound
  async retryLoad(): Promise<void> {
    this.isLoading = true;
    await this.loadSettings();
  }

  @bound
  async handleSave(): Promise<void> {
    const addNotification = this.runtime.notify.addNotification;
    const settings = this.settings;
    // Fail closed: never PUT values that were not read back from the server.
    if (!settings) return;

    // Send only what THIS SCOPE can own. The page used to PUT all fifteen keys unconditionally, and
    // in the `PLATFORM / No site` scope eight of them are per-site: the API refuses such a PUT
    // whole, so the platform keys the operator had just edited were discarded with it and the screen
    // reported only the bare token `site_required`. The filter is the server's own answer
    // (`PlatformSettingLocks`), not a second list kept here — the same facts the inputs are disabled
    // from, so what is greyed out is exactly what is not sent.
    const payload = GeneralSettingsPageActions.buildPayload(settings);
    // BOTH, and they are not the same test. `shown` is what this scope is editing; `writable` is what
    // the API would accept. A platform admin inside a site may WRITE a platform key, but that control
    // lives in the platform scope — sending its form value from here would push a value nobody on this
    // screen could see, overwriting whatever another admin changed since the page loaded.
    const sendable = this.sendable(payload);

    if (Object.keys(sendable).length === 0) {
      addNotification({
        title: AdminI18n.t('settings.general.nothingToSave'),
        message: AdminI18n.t('settings.general.nothingOnThisPageCan'),
        type: NotificationType.ERROR
      });
      return;
    }

    const changed = Object.fromEntries(
      Object.entries(sendable).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(this.loadedPayload[key])),
    );

    // An address the sign-in page would not follow is refused here, never stored and then ignored.
    if (changed.signup_page_path && !LocalPathUtils.safe(changed.signup_page_path)) {
      addNotification({
        title: AdminI18n.t('settings.general.saveFailed'),
        message: AdminI18n.t('settings.general.signupPagePathDescription'),
        type: NotificationType.ERROR
      });
      return;
    }

    this.isSaving = true;
    try {
      if (Object.keys(changed).length > 0) await AdminSystemSettingsClient.update(changed);
      this.loadedPayload = payload;
      this.loadedSettings = settings;

      // The WHOLE form state, not just what was sent. `AdminUrlUtils.resolveFrontendBaseUrl` reads
      // `frontend_url`/`site_url` from this context for every "view on site" link; registering only
      // the sent subset would leave them undefined in a site scope, where those keys are not shown.
      this.registerSettings(settings);

      addNotification({
        title: AdminI18n.t('settings.general.settingsSaved'),
        message: AdminI18n.t('settings.general.configurationUpdatedSuccessfully'),
        type: NotificationType.SUCCESS
      });
    } catch (err: any) {
      // Was a single opaque sentence for every failure, so a 403 was indistinguishable from a bad URL.
      addNotification({
        title: AdminI18n.t('settings.general.saveFailed'),
        message: err?.message || AdminI18n.t('settings.general.couldNotSaveSettings'),
        type: NotificationType.ERROR
      });
    } finally {
      this.isSaving = false;
    }
  }

  @bound
  async handleSendTelemetryTest(): Promise<void> {
    const addNotification = this.runtime.notify.addNotification;
    this.isSendingTelemetryTest = true;
    try {
      const result = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.EMAIL_TELEMETRY_TEST, {});
      const recipientsCount = Number(result?.recipientsCount || 0);
      addNotification({
        title: AdminI18n.t('settings.general.telemetryTestSent'),
        message: recipientsCount > 0
          ? (recipientsCount === 1
            ? AdminI18n.t('settings.general.testEmailDispatchedOne')
            : AdminI18n.t('settings.general.testEmailDispatchedMany', { count: recipientsCount }))
          : AdminI18n.t('settings.general.testEmailDispatched'),
        type: NotificationType.SUCCESS
      });
    } catch (err: any) {
      addNotification({
        title: AdminI18n.t('settings.general.testFailed'),
        message: err?.message || AdminI18n.t('settings.general.failedToSendTelemetryTest'),
        type: NotificationType.ERROR
      });
    } finally {
      this.isSendingTelemetryTest = false;
    }
  }
}
