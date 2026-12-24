import React from 'react';
import { ReactNode } from 'react';
import { state } from '@fromcode119/react-class-components';
import { ILoadedPlugin } from '@fromcode119/core/client';
import { AdminComponent } from '@/components/view/admin-component.client';
import { PlatformAccess } from '@/lib/tenants/platform-access';
import { INotificationContextType } from '@/components/interfaces/notification-context-type.interface';
import { IDependencyIssue } from '@/components/ui/interfaces/dependency-issue.interface';
import { IUploadPreviewSection } from '@/components/ui/interfaces/upload-preview-section.interface';
import { IPluginInstallOperation } from '@/lib/interfaces/plugin-install-operation.interface';
import { InstalledPluginsView } from '@/app/plugins/installed/components/view/installed-plugins-view.client';
import { InstalledPluginsPageActions } from '@/app/plugins/installed/installed-plugins-page-actions';
import { InstalledPluginsPageController } from '@/app/plugins/installed/installed-plugins-page-controller';
import { IInstalledPluginMarketplaceItem } from '@/app/plugins/installed/interfaces/installed-plugin-marketplace-item.interface';
import { IInstalledPluginsPageClientState } from '@/app/plugins/installed/interfaces/installed-plugins-page-client-state.interface';
import { IInstalledPluginsPageHost } from '@/app/plugins/installed/interfaces/installed-plugins-page-host.interface';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';
import { PlatformSettingLocks } from '@/lib/settings/platform-setting-locks';
import { PluginConsentHost } from '@/components/plugins/view/plugin-consent-host.client';
import { PluginVersionsDialog } from '@/components/plugins/view/plugin-versions-dialog.client';
import { IPluginConsentSummary } from '@/components/plugins/interfaces/plugin-consent-summary.interface';

export class InstalledPluginsPageClient
  extends AdminComponent
  implements IInstalledPluginsPageHost {
  declare state: IInstalledPluginsPageClientState;

  mounted = false;

  private prevRefreshVersion: any = undefined;
  private readonly fileInputRef = React.createRef<HTMLInputElement>();
  private readonly actions = new InstalledPluginsPageActions(this);

  @state plugins: ILoadedPlugin[] = [];
  @state marketplaceData: IInstalledPluginMarketplaceItem[] = [];
  @state loading = true;
  /** Where the operator stands; the platform's controls wait until it is known. */
  @state siteScope = false;
  @state scopeKnown = false;
  @state searchQuery = '';
  @state showDeleteConfirm = false;
  @state showDependencyConfirm = false;
  @state dependencyIssues: IDependencyIssue[] = [];
  @state targetPlugin: string | null = null;
  @state pluginToDelete: string | null = null;
  @state isDeleting = false;
  @state isActivating = false;
  @state isUploading = false;
  @state isInspectingUpload = false;
  @state isDropActive = false;
  @state pendingUploadId: string | null = null;
  @state uploadProgressLabel: string | null = null;
  @state uploadProgressPercent: number | null = null;
  @state showUploadPreview = false;
  @state uploadPreviewTitle = '';
  @state uploadPreviewDescription = '';
  @state uploadPreviewSections: IUploadPreviewSection[] = [];
  @state operationStatus: IPluginInstallOperation | null = null;
  @state imageErrors: Record<string, boolean> = {};
  @state pendingUploadSlug: string | null = null;
  @state consentSlugs: string[] = [];
  /** The plugin whose versions are being chosen. */
  @state versionsSlug: string | null = null;
  @state consentInitial: IPluginConsentSummary | null = null;
  /** Every available update is being installed, from this page or from another. */
  @state updatingAll = false;
  private unsubscribe: (() => void) | null = null;

  get notify(): INotificationContextType {
    return this.runtime.notify;
  }

  triggerRefresh(): void {
    this.runtime.plugins?.triggerRefresh?.();
  }

  patch(patch: Partial<IInstalledPluginsPageClientState>): void {
    this.setState(patch as never);
  }

  patchWith(updater: (state: IInstalledPluginsPageClientState) => Partial<IInstalledPluginsPageClientState>): void {
    this.setState(((value: IInstalledPluginsPageClientState) => updater(value)) as never);
  }

  refresh(): Promise<void> {
    return this.actions.fetchPlugins();
  }

  componentDidMount(): void {
    this.mounted = true;
    void PlatformSettingLocks.load().then((locks) => {
      if (!this.mounted) return;
      this.siteScope = locks.isSiteScope();
      this.scopeKnown = true;
    });
    this.readUpdatingAll();
    this.unsubscribe = PlatformWorkTracker.subscribe(() => this.readUpdatingAll());
    this.prevRefreshVersion = this.runtime.plugins?.refreshVersion;
    void this.actions.fetchPlugins();
  }

  /** Mirrors the original `useEffect(..., [refreshVersion])`. */
  componentDidUpdate(): void {
    if (this.runtime.plugins?.refreshVersion !== this.prevRefreshVersion) {
      this.prevRefreshVersion = this.runtime.plugins?.refreshVersion;
      void this.actions.fetchPlugins();
    }
  }

  componentWillUnmount(): void {
    this.mounted = false;
    this.unsubscribe?.();
  }

  private readUpdatingAll(): void {
    this.updatingAll = PlatformWorkTracker.isRunning(PlatformWorkKind.UPDATE_ALL);
  }

  /**
   * The host's answer for the actions class and the view alike — one source, never two. A platform admin
   * standing in a SITE does not get the platform's controls either: installing, switching a plugin on or
   * off (for every site) and removing it are platform acts, not this site's. Off until the scope is known.
   */
  get canManage(): boolean {
    return PlatformAccess.canManagePlatform(this.auth.user) && this.scopeKnown && !this.siteScope;
  }

  render(): ReactNode {
    return (
      <>
      <PluginConsentHost slugs={this.consentSlugs} initial={this.consentInitial}
        onApproved={() => undefined} onFinished={() => void this.actions.consentFinished()} />
      <PluginVersionsDialog slug={this.versionsSlug} onClose={() => { this.versionsSlug = null; }} onChanged={() => this.actions.fetchPlugins()}
        name={this.plugins.find((plugin) => plugin.manifest.slug === this.versionsSlug)?.manifest.name || String(this.versionsSlug || '')} />
      <InstalledPluginsView
        onVersions={(slug) => { this.versionsSlug = slug; }}
        canManage={this.canManage}
        siteScope={this.siteScope}
        closeDeleteConfirm={() => {
          this.showDeleteConfirm = false;
          this.pluginToDelete = null;
        }}
        closeDependencyConfirm={() => {
          this.showDependencyConfirm = false;
          this.targetPlugin = null;
        }}
        closeUploadPreview={() => this.actions.closeUploadPreview()}
        confirmUploadPreview={() => this.actions.confirmUploadPreview()}
        deleteConfirmDescription={InstalledPluginsPageController.deleteConfirmDescription(this.pluginToDelete, this.plugins)}
        dependencyIssues={this.dependencyIssues}
        failedPluginsCount={InstalledPluginsPageController.countFailed(this.plugins)}
        heldPluginsCount={InstalledPluginsPageController.countHeld(this.plugins)}
        waitingUpdatesCount={InstalledPluginsPageController.waitingUpdateSlugs(this.plugins).length}
        updateCount={Object.keys(InstalledPluginsPageController.updateTargets(this.plugins, this.marketplaceData)).length}
        updatingAll={this.updatingAll}
        onUpdateAll={() => this.actions.updateAll()}
        onReapproveAll={async () => this.actions.reapproveAll()}
        filteredPlugins={InstalledPluginsPageController.filterPlugins(this.plugins, this.searchQuery)}
        fileInputRef={this.fileInputRef}
        handleDragLeave={(event) => {
          event.preventDefault();
          event.stopPropagation();
          this.isDropActive = false;
        }}
        handleDragOver={(event) => {
          event.preventDefault();
          event.stopPropagation();
          this.isDropActive = true;
        }}
        handleDrop={async (event) => {
          event.preventDefault();
          event.stopPropagation();
          this.isDropActive = false;
          await this.actions.inspectPluginFile(event.dataTransfer.files?.[0]);
        }}
        handleFileChange={async (event) => {
          const file = event.target.files?.[0];
          await this.actions.inspectPluginFile(file);
          if (this.fileInputRef.current) this.fileInputRef.current.value = '';
        }}
        hasPluginUpdate={(plugin) => InstalledPluginsPageController.hasUpdate(plugin, this.marketplaceData)}
        handleToggle={(slug, currentEnabled, options) => this.actions.handleToggle(slug, currentEnabled, options)}
        handleUploadClick={() => {
          if (this.isUploading || this.isInspectingUpload) return;
          this.fileInputRef.current?.click();
        }}
        imageErrors={this.imageErrors}
        isActivating={this.isActivating}
        isDeleting={this.isDeleting}
        isDropActive={this.isDropActive}
        isInspectingUpload={this.isInspectingUpload}
        isUploading={this.isUploading}
        loading={this.loading}
        operationStatus={this.operationStatus}
        onNavigate={(href) => this.router.push(href)}
        markImageError={(slug) => {
          this.imageErrors = { ...this.imageErrors, [slug]: true };
        }}
        onDeleteConfirm={() => this.actions.deleteConfirmed()}
        onDeletePrompt={(slug) => {
          this.pluginToDelete = slug;
          this.showDeleteConfirm = true;
        }}
        searchQuery={this.searchQuery}
        setSearchQuery={(value) => {
          this.searchQuery = value;
        }}
        showDeleteConfirm={this.showDeleteConfirm}
        showDependencyConfirm={this.showDependencyConfirm}
        showUploadPreview={this.showUploadPreview}
        targetPlugin={this.targetPlugin}
        theme={this.theme}
        toggleDependencies={(recursive, force) => this.actions.toggleDependencies(recursive, force)}
        uploadProgressLabel={this.uploadProgressLabel}
        uploadProgressPercent={this.uploadProgressPercent}
        uploadPreviewDescription={this.uploadPreviewDescription}
        uploadPreviewSections={this.uploadPreviewSections}
        uploadPreviewTitle={this.uploadPreviewTitle}
      />
      </>
    );
  }
}
