import { NotificationType } from '@/components/enums/notification-type.enum';
import { MouseEvent, ReactElement } from 'react';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { IPluginEntry, VersionComparisonService } from '@fromcode119/core/client';
import { PluginInstallOperationService } from '@/lib/plugin-install-operation-service';
import { PluginUpdateAll } from '@/lib/platform-work/plugin-update-all';
import { PlatformWorkTracker } from '@/lib/platform-work/platform-work-tracker';
import { PlatformWorkKind } from '@/lib/platform-work/enums/platform-work-kind.enum';
import { PluginVersionWaitService } from '@/lib/plugin-version-wait-service';
import { PlatformOnlyPanel } from '@/components/view/platform-only-panel.client';
import { PlatformAccess } from '@/lib/tenants/platform-access';
import { AdminComponent } from '@/components/view/admin-component.client';
import { PageBar } from '@/components/ui/view/page-bar.client';
import { Tabs } from '@/components/ui/view/tabs.client';
import { SearchField } from '@/components/ui/view/search-field.client';
import { ListCard } from '@/components/ui/view/list-card.client';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { MarketplacePluginCard } from '@/app/plugins/marketplace/components/view/marketplace-plugin-card.client';
import { MarketplaceLoadingGrid } from '@/app/plugins/marketplace/components/view/marketplace-loading-grid.client';
import { MarketplaceEmptyState } from '@/app/plugins/marketplace/components/view/marketplace-empty-state.client';
import { state } from '@fromcode119/react-class-components';
import { PlatformScopeGate } from '@/components/view/platform-scope-gate.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PluginConsentRequest } from '@/components/plugins/plugin-consent-request';
import { PluginConsentHost } from '@/components/plugins/view/plugin-consent-host.client';
import { MarketplacePluginCopy } from '@/app/plugins/marketplace/marketplace-plugin-copy';

export class MarketplacePage extends AdminComponent {
  private mounted = false;
  private prevRefreshVersion: any = undefined;

  @state plugins: IPluginEntry[] = [];
  @state installedPlugins: any[] = [];
  @state loading = true;
  /** The catalogue address the api read, or null when no marketplace is set for this scope. */
  @state catalogSource: string | null = null;
  @state installing: string | null = null;
  @state updatingAll = false;
  @state searchQuery = '';
  /** Which part of the catalogue is listed: all of it, what is installed, or what has an update. */
  @state part = 'all';
  @state imageErrors: Record<string, boolean> = {};
  @state consentSlugs: string[] = [];
  private unsubscribe: (() => void) | null = null;

  /** Installing code onto the shared container is the platform's act, never a site's. */
  private get canManagePlatform(): boolean {
    return PlatformAccess.canManagePlatform(this.auth.user);
  }

  componentDidMount(): void {
    this.mounted = true;
    if (!this.canManagePlatform) {
      this.loading = false;
      return;
    }
    this.updatingAll = PlatformWorkTracker.isRunning(PlatformWorkKind.UPDATE_ALL);
    this.unsubscribe = PlatformWorkTracker.subscribe(() => { this.updatingAll = PlatformWorkTracker.isRunning(PlatformWorkKind.UPDATE_ALL); });
    void this.fetchData();
  }

  componentDidUpdate(): void {
    if (!this.canManagePlatform) return;
    // Mid-batch the api may be restarting: the list is read again when the batch ends.
    if (this.updatingAll) return;
    if (this.runtime.plugins?.refreshVersion !== this.prevRefreshVersion) {
      void this.fetchData(true);
    }
  }

  componentWillUnmount(): void {
    this.mounted = false;
    this.unsubscribe?.();
  }

  private async fetchData(refresh = false): Promise<void> {
    this.prevRefreshVersion = this.runtime.plugins?.refreshVersion;
    this.loading = true;
    try {
      // A refresh must SEE the post-update state — the short-lived GET response cache would happily
      // repaint the pre-update versions and make a finished update look like it did nothing.
      const [marketData, instData] = await Promise.all([
        AdminApi.get(AdminConstants.ENDPOINTS.PLUGINS.MARKETPLACE, refresh ? { noDedupe: true } : undefined),
        AdminApi.get(AdminConstants.ENDPOINTS.PLUGINS.LIST, refresh ? { noDedupe: true } : undefined)
      ]);
      const rawPlugins = marketData.plugins || [];

      // Group by slug to show only latest
      const grouped: Record<string, IPluginEntry> = {};
      rawPlugins.forEach((p: IPluginEntry) => {
        if (!grouped[p.slug] || VersionComparisonService.isGreater(p.version, grouped[p.slug].version)) {
          grouped[p.slug] = p;
        }
      });

      if (!this.mounted) return;
      this.plugins = Object.values(grouped);
      this.catalogSource = marketData.source ?? null;
      this.installedPlugins = Array.isArray(instData) ? instData : [];
    } catch (err) {
      console.error("Failed to fetch marketplace data", err);
    } finally {
      if (this.mounted) this.loading = false;
    }
  }

  private async handleInstall(e: MouseEvent, slug: string, targetVersion: string): Promise<void> {
    e.stopPropagation();
    if (this.installing) return;

    const notify = this.runtime.notify.notify;
    const triggerRefresh = this.runtime.plugins?.triggerRefresh;
    const isUpdate = Boolean(this.installedPlugins.find((p) => (p.manifest?.slug || p.slug) === slug));

    try {
      this.installing = slug;
      notify(NotificationType.INFO, isUpdate ? AdminI18n.t('plugins.list.updatingPlugin') : AdminI18n.t('plugins.list.installingPlugin'), AdminI18n.t(isUpdate ? 'plugins.list.updatingVersion' : 'plugins.list.stagingVersion', { slug, version: targetVersion }));

      const { operationId } = await PluginInstallOperationService.startMarketplaceInstall(slug, targetVersion);
      // Wait for the background operation to fully complete (handles restart recovery internally)
      await PluginInstallOperationService.waitForCompletion(operationId);
      await PluginVersionWaitService.waitForInstalledVersion(slug, targetVersion);

      if (triggerRefresh) {
        await Promise.resolve(triggerRefresh());
      }
      await this.fetchData(true);
      notify(NotificationType.SUCCESS, isUpdate ? AdminI18n.t('plugins.list.updateComplete') : AdminI18n.t('plugins.list.installationComplete'), AdminI18n.t(isUpdate ? 'plugins.list.wasUpdated' : 'plugins.list.wasInstalled', { slug, targetVersion }));
      this.consentSlugs = [slug]; // whatever it asks for that nobody approved yet waits for this dialog
    } catch (err: any) {
      if (isUpdate && (await PluginConsentRequest.pending(slug))) { this.consentSlugs = [slug]; return; }
      console.error('[Marketplace] Installation failed:', err);
      notify(NotificationType.ERROR, isUpdate ? AdminI18n.t('plugins.list.updateFailed') : AdminI18n.t('plugins.list.installationFailed'), err.message || AdminI18n.t(isUpdate ? 'plugins.list.failedToUpdate' : 'plugins.list.failedToInstall'));
    } finally {
      this.installing = null;
    }
  }

  /** Started here, followed by the console (`PluginUpdateAll`): its progress and its ending show on every page. */
  private async handleUpdateAll(pending: IPluginEntry[]): Promise<void> {
    if (this.updatingAll || this.installing) return;
    this.updatingAll = true;
    try {
      await PluginUpdateAll.start(Object.fromEntries(pending.map((plugin) => [plugin.slug, plugin.version])));
    } catch (err: any) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('plugins.list.updateAllFailed'), err.message || AdminI18n.t('plugins.list.theBatchUpdateDidNot'));
    } finally {
      this.updatingAll = PlatformWorkTracker.isRunning(PlatformWorkKind.UPDATE_ALL);
    }
  }

  private hasPendingUpdateFor(plugin: IPluginEntry): boolean {
    const inst = this.installedPlugins.find((i) => (i.manifest?.slug || i.slug) === plugin.slug);
    return Boolean(inst && VersionComparisonService.isGreater(plugin.version, inst.manifest?.version || inst.version));
  }

  private get filtered(): IPluginEntry[] {
    const { plugins, searchQuery } = this;
    return plugins.filter((p) => MarketplacePluginCopy.matches(p, this.installedPlugins.find((i) => (i.manifest?.slug || i.slug) === p.slug), searchQuery));
  }

  render(): ReactElement {
    return <PlatformScopeGate what={AdminI18n.t('plugins.list.theMarketplace')}>{this.renderMarketplace()}</PlatformScopeGate>;
  }

  private renderMarketplace(): ReactElement {
    if (!this.canManagePlatform) {
      return (
        <PlatformOnlyPanel detail={AdminI18n.t('plugins.list.theMarketplaceInstallsPluginsAnd')} />
      );
    }

    const theme = this.theme;
    const { loading, installing, searchQuery, installedPlugins, imageErrors } = this;
    const all = this.filtered;
    const isInstalled = (p: IPluginEntry): boolean => Boolean(installedPlugins.find((i) => (i.manifest?.slug || i.slug) === p.slug));
    const installedCount = all.filter(isInstalled).length;
    const updateCount = all.filter((p) => this.hasPendingUpdateFor(p)).length;
    // The batch updates every plugin, whatever the search shows, so its button counts them all.
    const pending = this.plugins.filter((p) => this.hasPendingUpdateFor(p));
    const shown = this.part === 'installed' ? all.filter(isInstalled) : this.part === 'updates' ? all.filter((p) => this.hasPendingUpdateFor(p)) : all;

    return (
      <div className="fc-columns__stack">
        <PluginConsentHost slugs={this.consentSlugs} onApproved={() => undefined} onFinished={() => { this.consentSlugs = []; void this.fetchData(true); }} />
        <PageBar lead={(
          <Tabs label={AdminI18n.t('plugins.list.theMarketplace')} value={this.part} onChange={(id: string) => { this.part = id; }}
            tabs={[
              { id: 'all', label: AdminI18n.t('plugins.list.available'), count: all.length },
              { id: 'installed', label: AdminI18n.t('plugins.list.installed'), count: installedCount },
              { id: 'updates', label: AdminI18n.t('plugins.list.updates'), count: updateCount },
            ]} />
        )}>
          <SearchField value={searchQuery} onChange={(value: string) => { this.searchQuery = value; }} placeholder={AdminI18n.t('plugins.list.searchGlobalMarketplace')} />
          {pending.length > 0 ? (
            <Button variant={ButtonVariant.PRIMARY} disabled={Boolean(installing)} isLoading={this.updatingAll} onClick={() => this.handleUpdateAll(pending)}>{AdminI18n.t('plugins.list.updateAll', { count: pending.length })}</Button>
          ) : null}
        </PageBar>

        {loading ? (
          <ListCard><MarketplaceLoadingGrid theme={theme} /></ListCard>
        ) : shown.length === 0 ? (
          <MarketplaceEmptyState configured={Boolean(this.catalogSource) || Boolean(this.searchQuery) || all.length > 0} />
        ) : (
          <ListCard>
            {shown.map((plugin) => {
              const installed = installedPlugins.find((p) => (p.manifest?.slug || p.slug) === plugin.slug);
              const installedVersion = installed ? (installed.manifest?.version || installed.version) : null;
              const hasUpdate = Boolean(installed && VersionComparisonService.isGreater(plugin.version, installedVersion));
              return (
                <MarketplacePluginCard
                  key={plugin.slug}
                  plugin={plugin}
                  theme={theme}
                  installed={installed}
                  installedVersion={installedVersion}
                  hasUpdate={hasUpdate}
                  hasImageError={imageErrors[plugin.slug]}
                  installing={installing}
                  canInstall={this.canManagePlatform}
                  onOpenDetail={() => this.router.push(AdminConstants.ROUTES.PLUGINS.MARKETPLACE_DETAIL(plugin.slug))}
                  onOpenInstalled={(e) => { e.stopPropagation(); this.router.push(AdminConstants.ROUTES.PLUGINS.DETAIL(plugin.slug)); }}
                  onInstall={(e) => this.handleInstall(e, plugin.slug, plugin.version)}
                  onImageError={() => { this.imageErrors = { ...this.imageErrors, [plugin.slug]: true }; }}
                />
              );
            })}
          </ListCard>
        )}
      </div>
    );
  }
}
