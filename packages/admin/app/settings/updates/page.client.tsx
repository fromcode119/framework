import { NotificationType } from '@/components/enums/notification-type.enum';
import { ReactNode } from 'react';
import { state, bound } from '@fromcode119/react-class-components';
import { PlatformOnlyPanel } from '@/components/view/platform-only-panel.client';
import { PlatformScopeGate } from '@/components/view/platform-scope-gate.client';
import { PlatformAccess } from '@/lib/tenants/platform-access';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Loader } from '@/components/ui/view/loader.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { ConfirmDialog } from '@/components/ui/view/confirm-dialog.client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { FrameworkIcons } from '@fromcode119/react';
import { AppEnv } from '@/lib/env';
import { CompactPageHeader } from '@/components/ui/view/compact-page-header.client';
import { AutomaticUpdatesCard } from '@/app/settings/updates/automatic-updates-card.client';
import { PlatformUpdateCard } from '@/app/settings/updates/platform-update-card.client';
import { PlatformUpdateView } from '@/app/settings/updates/platform-update-view';
import { WaitingPluginUpdates } from '@/app/settings/updates/waiting-plugin-updates.client';
import { IPluginUpdateReport } from '@/app/settings/updates/interfaces/plugin-update-report.interface';
import { PendingSavesBar } from '@/components/ui/view/pending-saves-bar.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PlatformUpdateFollower } from '@/lib/platform-work/platform-update-follower';

export class UpdatesPage extends AdminComponent {
  @state status: any = null;
  @state loading = true;
  @state updating = false;
  @state showConfirm = false;
  /** Set when the check FAILED: that is "not known", never "up to date". */
  @state checkError: string | null = null;
  @state pluginReport: IPluginUpdateReport | null = null;

  /** Updating replaces the platform's own code, under every site at once. */
  private get canManagePlatform(): boolean {
    return PlatformAccess.canManagePlatform(this.auth.user);
  }

  async componentDidMount(): Promise<void> {
    if (!this.canManagePlatform) {
      this.loading = false;
      return;
    }
    await this.fetchStatus();
  }

  private get notify(): (type: any, title: string, message: string) => void {
    return this.runtime.notify.notify;
  }

  private get installedVersion(): string {
    return String(this.status?.current || AppEnv.APP_VERSION || '').trim();
  }

  /**
   * Whether this installation can rewrite its own files. The API says so; it is not inferred here,
   * because the admin cannot see the filesystem the api runs on.
   */
  private get canApplyInPlace(): boolean {
    return this.status?.canApplyInPlace !== false;
  }

  @bound
  async fetchStatus(refresh = false): Promise<void> {
    this.loading = true;
    this.checkError = null;
    try {
      const data = await AdminApi.get(`${AdminConstants.ENDPOINTS.SYSTEM.UPDATE_CHECK}${refresh === true ? '?refresh=1' : ''}`, { noDedupe: refresh === true });
      this.status = data;
    } catch (err: any) {
      const message = err?.message || AdminI18n.t('settings.updates.theFrameworkRegistryCouldNot');
      this.status = null;
      this.checkError = message;
      this.notify(NotificationType.ERROR, AdminI18n.t('settings.updates.updateCheckFailed'), message);
    } finally {
      this.loading = false;
    }
  }

  @bound
  takeStatus(check: any): void {
    this.status = check;
  }

  @bound
  takeReport(report: IPluginUpdateReport | null): void {
    this.pluginReport = report;
  }

  @bound
  checkAgain(): void {
    void this.fetchStatus(true); // look again, not from the api's memory
  }

  @bound
  refresh(): void {
    void this.fetchStatus();
  }

  @bound
  async handleUpdate(): Promise<void> {
    this.updating = true;
    try {
      // An image installation is updated by its updater service, which takes no file backup.
      if (!this.status?.selfUpdate) this.notify(NotificationType.INFO, AdminI18n.t('settings.updates.updateStarted'), AdminI18n.t('settings.updates.creatingSystemBackupAndApplying'));
      const data = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.UPDATE_APPLY);
      if (data?.requested) {
        // An image installation: the updater does it. The panel follows its reports.
        this.notify(NotificationType.INFO, AdminI18n.t('settings.updates.selfUpdate.requestedTitle'), AdminI18n.t(data.updaterRunning ? 'settings.updates.selfUpdate.requested' : 'settings.updates.selfUpdate.notRunning', { version: data.requested }));
        if (data.updaterRunning) PlatformUpdateFollower.begin();
        this.showConfirm = false;
        this.updating = false;
        await this.fetchStatus();
        return;
      }
      this.notify(NotificationType.SUCCESS, AdminI18n.t('settings.updates.updateComplete'), AdminI18n.t('settings.updates.systemUpdatedToVThe', { version: data.version }));
      this.showConfirm = false;

      // Wait a bit for the notify to be seen and for potential server restart
      setTimeout(() => {
        window.location.reload();
      }, 5000);
    } catch (err: any) {
      this.notify(NotificationType.ERROR, AdminI18n.t('settings.updates.updateFailed'), err.message);
      this.updating = false;
    }
  }

  @bound
  openConfirm(): void {
    this.showConfirm = true;
  }

  @bound
  closeConfirm(): void {
    this.showConfirm = false;
  }

  render(): ReactNode {
    // WHERE before WHO, as on Infrastructure and Backups. Applying an update replaces the framework
    // every site runs on and restarts the box; offering that button from a console headed with one
    // customer's name says it is that customer's to press.
    return (
      <PlatformScopeGate page what={AdminI18n.t('settings.updates.updates')}>
        {this.body()}
      </PlatformScopeGate>
    );
  }

  private body(): ReactNode {
    if (!this.canManagePlatform) {
      return (
        <PlatformOnlyPanel detail={AdminI18n.t('settings.updates.aSystemUpdateReplacesThe')} />
      );
    }

    const { loading, updating, status } = this;
    if (loading && !status) return <Loader fullPage label={AdminI18n.t('settings.updates.checkingTheUpdateRegistry')} />;

    const view = new PlatformUpdateView(status, this.checkError, this.installedVersion);
    return (
      <div className="flex flex-col h-full">
        <CompactPageHeader
          theme={this.theme}
          title={AdminI18n.t('settings.updates.systemUpdates')}
          subtitle={AdminI18n.t('settings.updates.platformAndMarketplacePlugins')}
          actions={(
            <Button variant={ButtonVariant.SECONDARY} isLoading={loading} icon={<FrameworkIcons.Refresh size={15} />} onClick={this.checkAgain}>
              {AdminI18n.t('settings.updates.checkForUpdates')}
            </Button>
          )}
        />

        <div className="fc-columns__stack">
          <PlatformUpdateCard update={view} releases={status?.releases || []} installing={updating} onInstall={this.openConfirm} onChanged={this.refresh} onPolled={this.takeStatus} />
          <WaitingPluginUpdates report={this.pluginReport} />
          <AutomaticUpdatesCard platform={status?.selfUpdate ? status.selfUpdate.plan?.automatic === true : undefined} onPlatformSaved={this.refresh} onReport={this.takeReport} />
          <PendingSavesBar />

          <ConfirmDialog
            isOpen={this.showConfirm}
            onClose={this.closeConfirm}
            onConfirm={this.handleUpdate}
            isLoading={updating}
            title={AdminI18n.t('settings.updates.applySystemUpdate')}
            description={AdminI18n.t(this.canApplyInPlace ? 'settings.updates.youAreAboutToUpdate' : 'settings.updates.youAreAboutToUpdateBesideRunning', { PRODUCT_NAME: AppEnv.PRODUCT_NAME, installedVersion: this.installedVersion, latestVersion: view.latest })}
          />
        </div>
      </div>
    );
  }
}
