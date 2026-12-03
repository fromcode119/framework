import { NotificationType } from '@/components/enums/notification-type.enum';
import { bound } from '@fromcode119/react-class-components';
import { DefaultLocaleOnlyPaths } from '@fromcode119/core/client';
import { ContextBridge } from '@fromcode119/react';
import { LocalizationSettingsIo } from '@/app/settings/localization/localization-settings-io';
import { LocalizationSettingsPageState } from '@/app/settings/localization/page-state.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminSystemSettingsClient } from '@/lib/settings/admin-system-settings-client';

/**
 * Reading the localization settings and writing them back.
 */
export abstract class LocalizationSettingsPageActions extends LocalizationSettingsPageState {
  /** The form as it was last read or written — what Discard puts back and the save bar compares with. */
  private loadedForm: ReturnType<LocalizationSettingsPageActions['currentForm']> | null = null;

  private currentForm() {
    return {
      locales: this.locales,
      defaultLocale: this.defaultLocale,
      adminDefaultLocale: this.adminDefaultLocale,
      frontendDefaultLocale: this.frontendDefaultLocale,
      localeUrlStrategy: this.localeUrlStrategy,
      defaultLocaleOnlyPaths: this.defaultLocaleOnlyPaths,
      measurementSystem: this.measurementSystem,
      country: this.country,
    };
  }

  private static serialize(form: Record<string, unknown>): string {
    return JSON.stringify(form, (_key, value) => (value && typeof value === 'object' && 'value' in value && !Array.isArray(value) ? value.value : value));
  }

  private rememberLoaded(): void {
    this.loadedForm = this.currentForm();
  }

  /** Whether anything differs from what was read: the save bar's question. */
  protected get isDirty(): boolean {
    if (!this.loadedForm || !this.locales) return false;
    return LocalizationSettingsPageActions.serialize(this.currentForm()) !== LocalizationSettingsPageActions.serialize(this.loadedForm);
  }

  @bound
  discardChanges(): void {
    const form = this.loadedForm;
    if (!form) return;
    this.locales = form.locales;
    this.defaultLocale = form.defaultLocale;
    this.adminDefaultLocale = form.adminDefaultLocale;
    this.frontendDefaultLocale = form.frontendDefaultLocale;
    this.localeUrlStrategy = form.localeUrlStrategy;
    this.defaultLocaleOnlyPaths = form.defaultLocaleOnlyPaths;
    this.measurementSystem = form.measurementSystem;
    this.country = form.country;
  }

  protected async loadLocalization(): Promise<void> {
    this.loadError = null;
    try {
      const loaded = await LocalizationSettingsIo.load();
      this.locales = loaded.locales;
      this.defaultLocale = loaded.defaultLocale;
      this.adminDefaultLocale = loaded.adminDefaultLocale;
      this.frontendDefaultLocale = loaded.frontendDefaultLocale;
      this.localeUrlStrategy = loaded.localeUrlStrategy;
      this.defaultLocaleOnlyPaths = loaded.defaultLocaleOnlyPaths;
      this.measurementSystem = loaded.measurementSystem;
      this.country = loaded.country;
      this.rememberLoaded();
    } catch (err: any) {
      this.locales = null;
      this.loadError = err?.message || AdminI18n.t('settings.localization.theLocalizationSettingsRequestFailed');
    } finally {
      this.isLoading = false;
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
    await this.loadLocalization();
  }

  /** The platform scope's one control: the console language, written to the platform's row. */
  @bound
  async handleSaveConsoleLanguage(): Promise<void> {
    const addNotification = this.runtime.notify.addNotification;
    this.isSaving = true;
    try {
      await AdminSystemSettingsClient.update({ admin_default_locale: this.adminDefaultLocale });
      this.loadedForm = this.loadedForm ? { ...this.loadedForm, adminDefaultLocale: this.adminDefaultLocale } : this.currentForm();
      LocalizationSettingsPageActions.followConsoleLanguage(this.adminDefaultLocale);
      addNotification({
        title: AdminI18n.t('settings.localization.localizationUpdated'),
        message: AdminI18n.t('settings.localization.consoleLanguageSaved'),
        type: NotificationType.SUCCESS
      });
    } catch (error: any) {
      addNotification({
        title: AdminI18n.t('settings.localization.saveFailed'),
        message: error?.message || AdminI18n.t('settings.localization.failedToSaveLocalizationSettings'),
        type: NotificationType.ERROR
      });
    } finally {
      this.isSaving = false;
    }
  }

  /**
   * Switch to a newly saved console language right away. A reload, because the plugins' screens are
   * put into the console's language by the api when the admin loads, not by this page.
   */
  private static followConsoleLanguage(locale: string): void {
    if (!locale || locale === AdminI18n.locale) return;
    AdminI18n.setLocale(locale);
    window.location.reload();
  }

  @bound
  async handleSave(): Promise<void> {
    const addNotification = this.runtime.notify.addNotification;
    const locales = this.locales;
    // Fail closed: never PUT a locale registry that was not read back from the server. The Save control
    // is not rendered in this state.
    if (!locales) return;
    this.isSaving = true;
    try {
      const cleaned = LocalizationSettingsIo.cleanLocales(locales);

      if (!cleaned.length) {
        addNotification({
          title: AdminI18n.t('settings.localization.invalidLocaleList'),
          message: AdminI18n.t('settings.localization.addAtLeastOneLocale'),
          type: NotificationType.ERROR
        });
        return;
      }

      const saved = await LocalizationSettingsIo.save(
        cleaned,
        {
          defaultLocale: this.defaultLocale,
          adminDefaultLocale: this.adminDefaultLocale,
          frontendDefaultLocale: this.frontendDefaultLocale
        },
        this.localeUrlStrategy,
        this.measurementSystem,
        this.country,
        this.defaultLocaleOnlyPaths,
      );

      this.locales = saved.cleaned;
      this.defaultLocale = saved.defaultLocale;
      this.adminDefaultLocale = saved.adminDefaultLocale;
      this.frontendDefaultLocale = saved.frontendDefaultLocale;
      this.rememberLoaded();

      this.registerSettings({
        localization_locales: JSON.stringify(saved.cleaned.map(({ id, ...rest }) => rest)),
        enabled_locales: saved.enabledCodes.join(','),
        default_locale: saved.defaultLocale,
        admin_default_locale: saved.adminDefaultLocale,
        frontend_default_locale: saved.frontendDefaultLocale,
        // `.value`, not the Enum instance: every consumer of the settings context reads a plain string,
        // so `settings.locale_url_strategy === 'path'` against a member object is permanently false and
        // an Enum reaching JSX renders as `[object Object]`.
        locale_url_strategy: this.localeUrlStrategy.value,
        default_locale_only_paths: DefaultLocaleOnlyPaths.parse(this.defaultLocaleOnlyPaths).join(','),
        measurement_system: this.measurementSystem.value,
        country: this.country
      });

      addNotification({
        title: AdminI18n.t('settings.localization.localizationUpdated'),
        message: AdminI18n.t('settings.localization.localeRegistryAndDefaultsHave'),
        type: NotificationType.SUCCESS
      });
      LocalizationSettingsPageActions.followConsoleLanguage(saved.adminDefaultLocale);
    } catch (error: any) {
      addNotification({
        title: AdminI18n.t('settings.localization.saveFailed'),
        message: error?.message || AdminI18n.t('settings.localization.failedToSaveLocalizationSettings'),
        type: NotificationType.ERROR
      });
    } finally {
      this.isSaving = false;
    }
  }
}
