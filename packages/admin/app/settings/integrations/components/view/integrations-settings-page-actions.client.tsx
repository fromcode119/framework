import { IntegrationsPageUtils } from '@/app/settings/integrations/integrations-page-utils';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminApi } from '@/lib/api';
import { IntegrationProviderFormHelper } from '@/app/settings/integrations/integration-provider-form-helper';
import { IntegrationStaleJsService } from '@/app/settings/integrations/integration-stale-js-service';
import { IIntegrationRecord } from '@/app/settings/integrations/interfaces/integration-record.interface';
import { IStoredProvider } from '@/app/settings/integrations/interfaces/stored-provider.interface';
import { IntegrationsSettingsPageReconcile } from '@/app/settings/integrations/components/view/integrations-settings-page-reconcile.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FrameworkIntegrationCopy } from '@/app/settings/integrations/framework-integration-copy';

/**
 * What the operator can DO here: load, add, save, enable, disable and remove a provider.
 *
 * Each write updates the one record it changed rather than re-loading the whole list, so the
 * selection and the open editor survive it.
 */
export abstract class IntegrationsSettingsPageActions extends IntegrationsSettingsPageReconcile {
  protected async loadIntegrations(): Promise<void> {
    const addNotification = this.runtime.notify.addNotification;
    this.loading = true;
    try {
      const response = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.INTEGRATIONS);
      const docs = Array.isArray(response?.docs) ? response.docs : [];
      const sorted = docs
        .filter((doc: any) => doc && typeof doc.key === 'string')
        .map((doc: IIntegrationRecord) => FrameworkIntegrationCopy.localize(doc))
        .sort((a: IIntegrationRecord, b: IIntegrationRecord) => a.label.localeCompare(b.label));
      IntegrationsPageUtils.hydrateFieldTypes(sorted);
      const platformOnlyType = await this.findPlatformOnlyType(sorted);
      if (!this.mounted) return;
      this.platformOnlyType = platformOnlyType;
      this.integrations = sorted;
      if (!sorted.length) {
        this.activeType = '';
        this.selectedProviderId = '';
        this.editor = null;
        return;
      }

      const queryType = this.queryType;
      const preferredType = queryType && sorted.some((integration: IIntegrationRecord) => integration.key === queryType)
        ? queryType
        : sorted[0].key;
      this.activeType = preferredType;
    } catch (error: any) {
      addNotification({
        type: NotificationType.ERROR,
        title: AdminI18n.t('settings.integrations.failedToLoadIntegrations'),
        message: error?.message || AdminI18n.t('settings.integrations.unableToReadIntegrationConfiguration')
      });
    } finally {
      if (this.mounted) this.loading = false;
    }
  }

  /**
   * A requested type this site's list does not carry may be one only the platform has (monitoring). Ask
   * for it: the api refuses a platform-only type with its label, so the page can say where it lives and
   * offer the switch instead of quietly opening the first type in the list.
   */
  private async findPlatformOnlyType(listed: IIntegrationRecord[]): Promise<{ key: string; label: string } | null> {
    const queryType = this.queryType;
    if (!queryType || listed.some((integration) => integration.key === queryType)) return null;
    try {
      await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.INTEGRATION(queryType));
      return null;
    } catch (error: any) {
      return error?.data?.error === 'platform_only_integration' ? { key: queryType, label: String(error.data.label || queryType) } : null;
    }
  }

  protected async handleResetStaleJavaScript(): Promise<void> {
    if (!IntegrationStaleJsService.isSupported()) return;
    this.resettingStaleJs = true;

    try {
      await IntegrationStaleJsService.clearCaches();
    } catch (error: any) {
      this.runtime.notify.addNotification({
        type: NotificationType.ERROR,
        title: AdminI18n.t('settings.integrations.staleJsResetFailed'),
        message: error?.message || AdminI18n.t('settings.integrations.unableToClearCachedAdmin')
      });
      this.resettingStaleJs = false;
      return;
    }

    IntegrationStaleJsService.reloadWithBuster();
  }

  /** Opens the add form in place of the list, for the type's default provider. */
  protected startAddProvider(): void {
    const activeIntegration = this.activeIntegration;
    if (!activeIntegration?.providers?.length) return;
    const first = this.definitionOf(activeIntegration.active?.provider ?? '') || this.definitionOf(activeIntegration.defaultProvider) || activeIntegration.providers[0];
    this.removeCandidateId = null;
    this.selectedProviderId = '';
    this.editor = this.newEditorFor(first.key);
  }

  /** Opens one saved provider for editing, in place of the list. */
  protected openProvider(providerId: string): void {
    const provider = this.activeProviders.find((entry) => entry.id === providerId);
    if (!provider) return;
    this.removeCandidateId = null;
    this.selectedProviderId = provider.id;
    this.editor = IntegrationProviderFormHelper.buildEditorForProvider(provider, this.definitionOf(provider.providerKey));
  }

  /** Leaves the editor for the list without saving. */
  protected closeEditor(): void {
    this.removeCandidateId = null;
    this.editor = null;
  }

  /**
   * The provider choice. A provider saved before comes back with its own values (its
   * secrets stay saved); one never saved starts from its defaults. Nothing changes until Save.
   */
  protected chooseProvider(providerKey: string): void {
    // Adding to a several-at-once type is always a NEW provider, even of a kind already saved.
    const saved = this.singleProvider ? this.activeProviders.find((entry) => entry.providerKey === providerKey) : undefined;
    const next = saved
      ? IntegrationProviderFormHelper.buildEditorForProvider(saved, this.definitionOf(providerKey))
      : this.newEditorFor(providerKey);
    // An edit like any other, so switching provider brings up the Save bar and Discard returns to the first.
    this.patchEditor(() => next);
  }

  protected async handleSaveProvider(): Promise<void> {
    const activeIntegration = this.activeIntegration;
    const editor = this.editor;
    if (!activeIntegration || !editor) return;
    const addNotification = this.runtime.notify.addNotification;
    const providerDefinition = activeIntegration.providers.find((provider) => provider.key === editor.providerKey);
    if (!providerDefinition) {
      addNotification({
        type: NotificationType.ERROR,
        title: AdminI18n.t('settings.integrations.invalidProvider'),
        message: AdminI18n.t('settings.integrations.selectedProviderIsNotAvailable')
      });
      return;
    }

    const validationErrors = IntegrationProviderFormHelper.validate(providerDefinition.fields || [], editor);
    if (validationErrors.length) {
      addNotification({
        type: NotificationType.ERROR,
        title: AdminI18n.t('settings.integrations.configurationInvalid'),
        message: validationErrors[0]
      });
      return;
    }

    this.saving = true;
    try {
      const payload = IntegrationProviderFormHelper.buildSavePayload(providerDefinition, editor, activeIntegration.allowMultipleActiveProviders);
      const response = await AdminApi.put(AdminConstants.ENDPOINTS.SYSTEM.INTEGRATION(activeIntegration.key), payload);
      const updatedIntegration = IntegrationProviderFormHelper.extractUpdatedIntegration(response);
      this.applyIntegrationUpdate(updatedIntegration);

      this.selectedProviderId = IntegrationProviderFormHelper.resolveNextProviderId(updatedIntegration, editor);
      // Back to the list; a one-provider type rebuilds its form from what was saved.
      this.editor = null;
      this.removeCandidateId = null;
      addNotification({
        type: NotificationType.SUCCESS,
        title: editor.isNew ? AdminI18n.t('settings.integrations.providerAdded') : AdminI18n.t('settings.integrations.providerUpdated'),
        message: AdminI18n.t('settings.integrations.configurationSaved', { label: providerDefinition.label })
      });
    } catch (error: any) {
      addNotification({
        type: NotificationType.ERROR,
        title: AdminI18n.t('settings.integrations.saveFailed'),
        message: error?.message || AdminI18n.t('settings.integrations.unableToSaveProviderConfiguration')
      });
    } finally {
      this.saving = false;
    }
  }

  protected async handleToggleProvider(provider: IStoredProvider): Promise<void> {
    const activeIntegration = this.activeIntegration;
    if (!activeIntegration) return;
    const addNotification = this.runtime.notify.addNotification;
    this.changingProviderId = provider.id;
    try {
      const response = await AdminApi.patch(
        AdminConstants.ENDPOINTS.SYSTEM.INTEGRATION_PROVIDER(activeIntegration.key, provider.id),
        { enabled: provider.enabled === false }
      );
      const updatedIntegration = IntegrationProviderFormHelper.extractUpdatedIntegration(response);
      this.applyIntegrationUpdate(updatedIntegration);
      addNotification({
        type: NotificationType.SUCCESS,
        title: AdminI18n.t('settings.integrations.providerStatusUpdated'),
        message: `${provider.name || provider.providerKey} is now ${provider.enabled === false ? 'enabled' : 'disabled'}.`
      });
    } catch (error: any) {
      addNotification({
        type: NotificationType.ERROR,
        title: AdminI18n.t('settings.integrations.statusUpdateFailed'),
        message: error?.message || AdminI18n.t('settings.integrations.unableToChangeProviderStatus')
      });
    } finally {
      this.changingProviderId = null;
    }
  }

  protected async handleRemoveProvider(provider: IStoredProvider): Promise<void> {
    const activeIntegration = this.activeIntegration;
    if (!activeIntegration) return;
    const addNotification = this.runtime.notify.addNotification;
    this.changingProviderId = provider.id;
    try {
      const response = await AdminApi.delete(AdminConstants.ENDPOINTS.SYSTEM.INTEGRATION_PROVIDER(activeIntegration.key, provider.id));
      const updatedIntegration = IntegrationProviderFormHelper.extractUpdatedIntegration(response);
      this.applyIntegrationUpdate(updatedIntegration);

      const updatedProviders = updatedIntegration.storedProviders || [];
      const nextSelected = updatedProviders[0]?.id || '';
      this.selectedProviderId = nextSelected;
      this.editor = null;
      this.removeCandidateId = null;
      addNotification({
        type: NotificationType.SUCCESS,
        title: AdminI18n.t('settings.integrations.providerRemoved'),
        message: AdminI18n.t('settings.integrations.hasBeenRemoved', { name: provider.name || provider.providerKey })
      });
    } catch (error: any) {
      addNotification({
        type: NotificationType.ERROR,
        title: AdminI18n.t('settings.integrations.removeFailed'),
        message: error?.message || AdminI18n.t('settings.integrations.unableToRemoveProvider')
      });
    } finally {
      this.changingProviderId = null;
    }
  }
}
