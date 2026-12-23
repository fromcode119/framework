import { PluginSettingsSubmission } from '@/components/plugins/plugin-settings-submission';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { ChangeEvent, FormEvent } from 'react';
import { bound } from '@fromcode119/react-class-components';
import { FileDownload } from '@/lib/file-download';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { PluginSettingsFormState } from '@/components/plugins/view/plugin-settings-form-state.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PluginSettingsRefusal } from '@/components/plugins/view/plugin-settings-refusal';

/**
 * Loading, saving, resetting, exporting and importing a plugin's settings.
 */
export abstract class PluginSettingsFormActions extends PluginSettingsFormState {
  async loadSettings(): Promise<void> {
    this.status = null;
    // A plugin that is not running has declared no settings yet, and asking for them is refused: the
    // refusal was logged as a failure on every visit. Nothing is requested; the empty state says why.
    if (this.waiting) {
      this.schema = null;
      this.settings = {};
      this.loading = false;
      return;
    }
    this.loading = true;
    try {
      const [schemaRes, settingsRes] = await Promise.all([
        AdminApi.get(this.schemaEndpoint),
        AdminApi.get(this.settingsEndpoint),
      ]);

      const nextSchema = schemaRes;
      const rawSettings: Record<string, any> = settingsRes.settings || {};
      const passwordFields = new Set<string>(
        (nextSchema.fields || []).filter((f: any) => f.type === 'password').map((f: any) => f.name)
      );
      const nextSavedSecrets = new Set<string>();
      const nextSettings: Record<string, any> = {};
      for (const [key, value] of Object.entries(rawSettings)) {
        if (passwordFields.has(key) && String(value || '').trim()) {
          nextSavedSecrets.add(key);
          nextSettings[key] = '';
        } else {
          nextSettings[key] = value;
        }
      }

      this.schema = nextSchema;
      this.settings = nextSettings;
      this.savedSecretFields = nextSavedSecrets;
      this.markClean();

      if (nextSchema.tabs && nextSchema.tabs.length > 0) {
        this.activeTab = nextSchema.tabs[0].id;
      }
    } catch (err: any) {
      // A 404 is the plugin saying it registered no settings: an answer, not a failure.
      if (err.status === 404) {
        this.schema = { fields: [] };
      } else {
        console.error('Failed to load settings:', err);
        this.status = { type: NotificationType.ERROR, message: AdminI18n.t('plugins.list.failedToLoadPluginSettings') };
      }
    } finally {
      this.loading = false;
    }
  }

  @bound
  async handleSave(): Promise<void> {
    this.saving = true;
    this.errors = {};
    this.status = null;

    try {
      await AdminApi.put(this.settingsEndpoint, PluginSettingsSubmission.of(this.settings, this.savedSecretFields));
      this.markClean();
      this.status = { type: NotificationType.SUCCESS, message: AdminI18n.t('plugins.list.settingsSavedSuccessfully') };
      this.triggerRefresh();
    } catch (err: any) {
      console.error('Save error:', err);
      if (err.data?.errors) {
        this.errors = PluginSettingsRefusal.perField(err.data);
        this.status = { type: NotificationType.ERROR, message: AdminI18n.t('plugins.list.validationFailedPleaseCheckThe') };
      } else {
        this.status = { type: NotificationType.ERROR, message: err.message || AdminI18n.t('plugins.list.failedToSaveSettings') };
      }
    } finally {
      this.saving = false;
    }
  }

  @bound
  async resetSettings(): Promise<void> {
    if (!confirm(AdminI18n.t('plugins.list.resetAllSettingsToDefaults'))) {
      return;
    }

    try {
      const res = await AdminApi.post(AdminConstants.ENDPOINTS.PLUGINS.SETTINGS_RESET(this.pluginSlug));
      const nextSettings = res.settings || {};
      this.settings = nextSettings;
      this.markClean();
      this.status = { type: NotificationType.SUCCESS, message: AdminI18n.t('plugins.list.settingsResetToDefaults') };
      this.triggerRefresh();
    } catch (err: any) {
      this.status = { type: NotificationType.ERROR, message: AdminI18n.t('plugins.list.resetFailed', { reason: err.message }) };
    }
  }

  @bound
  async exportSettings(): Promise<void> {
    try {
      await FileDownload.save(AdminConstants.ENDPOINTS.PLUGINS.SETTINGS_EXPORT(this.pluginSlug));
    } catch (err: any) {
      this.status = { type: NotificationType.ERROR, message: String(err?.message ?? '') };
    }
  }

  @bound
  importSettings(): void {
    this.importInputRef.current?.click();
  }

  @bound
  async handleImport(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const content = event.target?.result as string;
        const importedSettings = JSON.parse(content);

        await AdminApi.post(AdminConstants.ENDPOINTS.PLUGINS.SETTINGS_IMPORT(this.pluginSlug), importedSettings);
        await this.loadSettings();
        this.triggerRefresh();
        this.status = { type: NotificationType.SUCCESS, message: AdminI18n.t('plugins.list.settingsImportedSuccessfully') };
      } catch (error: any) {
        this.status = { type: NotificationType.ERROR, message: AdminI18n.t('plugins.list.importFailed', { reason: error.message }) };
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  /** Puts back what was read, and nothing is left to save. */
  @bound
  discardChanges(): void {
    this.settings = { ...this.baseline.settings };
    this.savedSecretFields = new Set(this.baseline.secrets);
    this.errors = {};
    this.isDirty = false;
  }

  handleFieldChange(fieldName: string, value: any): void {
    const next = { ...this.settings, [fieldName]: value };
    this.settings = next;
    // Typing a value back to what was read leaves nothing to save.
    this.isDirty = Object.keys({ ...next, ...this.baseline.settings })
      .some((key) => JSON.stringify(next[key] ?? null) !== JSON.stringify(this.baseline.settings[key] ?? null));

    if (this.savedSecretFields.has(fieldName) && value !== '') {
      const next = new Set(this.savedSecretFields);
      next.delete(fieldName);
      this.savedSecretFields = next;
    }

    // Clear error for this field
    if (this.errors[fieldName]) {
      const newErrors = { ...this.errors };
      delete newErrors[fieldName];
      this.errors = newErrors;
    }
  }

  @bound
  handleSubmit(event: FormEvent): void {
    event.preventDefault();
    this.handleSave();
  }
}
