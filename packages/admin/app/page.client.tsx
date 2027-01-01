import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { ReactElement } from 'react';
import { Button } from '@/components/ui/view/button.client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { DashboardDataService } from '@/app/services/dashboard-data-service';
import { ConsoleMenus } from '@/app/services/console-menus';
import { SidebarMenuService } from '@/app/services/sidebar-menu-service';
import { PlatformBrandingService } from '@/lib/platform-branding-service';
import { PlatformAccess } from '@/lib/tenants/platform-access';
import { AdminComponent } from '@/components/view/admin-component.client';
import { DashboardPageHeader } from '@/app/dashboard-page-header';
import { DashboardGettingStarted } from '@/app/dashboard-getting-started.client';
import { DashboardMissingConfig } from '@/app/dashboard-missing-config.client';
import { DashboardUpdateAlert } from '@/app/dashboard-update-alert';
import { DashboardUsageReportInvitation } from '@/app/dashboard-usage-report-invitation.client';
import { DashboardFooter } from '@/app/dashboard-footer';
import { DashboardWidgetBoard } from '@/app/dashboard-widget-board.client';
import { DashboardSystemWidgets } from '@/app/dashboard-system-widgets';
import { AdminPageKeys } from '@/lib/appearance/admin-page-keys';
import { bound, state } from '@fromcode119/react-class-components';
import { AdminPathUtils } from '@/lib/admin-path';
import { IPluginHealthCounts } from '@/app/plugins/health/interfaces/plugin-health-counts.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

export class AdminPage extends AdminComponent {
  private mounted = false;

  @state stats: any[] = [];
  @state activity: any[] = [];
  /** What this installation has and is missing — decides which face the dashboard shows. */
  @state installation: Record<string, any> | null = null;
  @state activePluginsCount = 0;
  @state loadingActivity = true;
  @state loadingStats = true;
  @state updateAvailable: any = null;
  /** Real plugin-registry counts behind the header status line; null until loaded or on failure. */
  @state health: IPluginHealthCounts | null = null;

  componentDidMount(): void {
    this.mounted = true;
    this.loadDashboard();
  }

  componentDidUpdate(): void {
    const prevAuth = this.prevAuthSnapshot;
    const prevRefresh = this.prevRefreshVersion;
    const auth = this.auth;
    const refreshVersion = this.runtime.plugins?.refreshVersion;

    const changed =
      prevAuth.isLoading !== auth?.isLoading ||
      prevAuth.user !== auth?.user ||
      prevRefresh !== refreshVersion;

    if (changed) {
      this.loadDashboard();
    }
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private prevAuthSnapshot: { isLoading: boolean; user: any } = { isLoading: true, user: null };
  private prevRefreshVersion: any = undefined;

  private loadDashboard(): void {
    const { user, isLoading: isAuthLoading } = this.auth;
    this.prevAuthSnapshot = { isLoading: isAuthLoading, user };
    this.prevRefreshVersion = this.runtime.plugins?.refreshVersion;

    if (isAuthLoading || !user) return;
    // An appearance that draws its own dashboard owns the landing: it reads only what its own screens
    // read, so neither the redirect below (built for the statistics THIS page needs) nor those fetches
    // apply. Redirecting sent every scoped member past the appearance's Overview.
    if (this.pageBody(AdminPageKeys.DASHBOARD)) return;

    // A scoped console user (a staff member, an editor) who cannot read the statistics this page is
    // built from goes to the first screen their menu offers instead.
    if (!this.userHasPermission(user, 'system:view')) {
      const home = SidebarMenuService.homePathFor(this.runtime.plugins?.menuItems ?? [], user);
      if (home) {
        this.router.replace(home);
        return;
      }
    }

    this.fetchStats();
    this.fetchPlugins();
    this.fetchActivity();
    this.fetchUpdate();
    this.fetchHealth();
  }

  /**
   * Permission check for role-protected dashboard controls. Admins (role 'admin' or '*') pass; otherwise
   * the user must hold the exact permission or a matching `<namespace>:*` wildcard.
   */
  private userHasPermission(user: any, required: string): boolean {
    const roles: string[] = Array.isArray(user?.roles) ? user.roles : [];
    if (roles.includes('admin')) return true;
    const permissions: string[] = Array.isArray(user?.permissions) ? user.permissions : [];
    return permissions.some(
      (p) => p === '*' || p === required || (p.endsWith(':*') && required.startsWith(p.slice(0, -1))),
    );
  }

  private async fetchStats(): Promise<void> {
    const sorted = await DashboardDataService.fetchStats();
    if (this.mounted && sorted) this.stats = sorted;
    if (this.mounted) this.loadingStats = false;
  }

  private async fetchPlugins(): Promise<void> {
    const count = await DashboardDataService.fetchPluginsCount();
    if (this.mounted && count !== null) this.activePluginsCount = count;
  }

  private async fetchActivity(): Promise<void> {
    try {
      const installation = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.STATS.INSTALLATION);
      if (this.mounted && installation) this.installation = installation;
    } catch {
      // Unreadable: fall through to the working board rather than claiming the install is empty.
    }
    const activity = await DashboardDataService.fetchActivity();
    if (this.mounted && activity) this.activity = activity;
    if (this.mounted) this.loadingActivity = false;
  }

  private async fetchUpdate(): Promise<void> {
    const updateAvailable = await DashboardDataService.fetchUpdate();
    if (this.mounted && updateAvailable) this.updateAvailable = updateAvailable;
  }

  /** A notice whose button leads to a page this console does not have is not shown. */
  private get reachesUpdates(): boolean {
    const plugins = this.runtime.plugins;
    return Boolean(plugins) && ConsoleMenus.reachesUpdates(plugins, this.auth?.user);
  }

  @bound private usageReportAnswered(): void {
    this.installation = { ...this.installation, usageReportUnanswered: false };
  }

  /** The platform's page: over the open site where there is one, or this console's own without tenancy. */
  @bound private openUpdates(): void {
    if (this.runtime.plugins?.counterpart) window.location.assign(AdminPathUtils.toPlatformPath(AdminConstants.ROUTES.SETTINGS.UPDATES));
    else this.router.push(AdminConstants.ROUTES.SETTINGS.UPDATES);
  }

  /**
   * Plugin registry health for the header status line. On failure `health` stays null and the header
   * states nothing — it must never fall back to a cheerful default.
   *
   * Not asked for at all unless this account may act on the PLATFORM: the registry is the state of the
   * one container every site runs on, so the endpoint answers `platform_admin_required` to a site
   * administrator. Calling it anyway logged a failure on every dashboard load for a question that was
   * never this account's to ask.
   */
  private async fetchHealth(): Promise<void> {
    if (!PlatformAccess.canManagePlatform(this.auth.user)) return;
    const counts = await DashboardDataService.fetchPluginHealthCounts();
    if (this.mounted) this.health = counts;
  }

  render(): ReactElement {
    const DashboardOverride = this.pageBody(AdminPageKeys.DASHBOARD);
    if (DashboardOverride) {
      return <DashboardOverride />;
    }
    const { user } = this.auth;
    const { slots, settings } = this.runtime.plugins;
    const { activity, loadingActivity, updateAvailable, installation } = this;

    const platformName = PlatformBrandingService.resolvePlatformName(settings as Record<string, unknown> | null | undefined);


    return (
      <div className="w-full pb-24 animate-in fade-in duration-500">
        {/* Premium Dashboard Header */}
        <DashboardPageHeader user={user} theme={this.theme} health={this.health} />

        <div className="fc-dashboard w-full py-6">
          {/* Update Alert */}
          {updateAvailable && this.reachesUpdates && (
            <DashboardUpdateAlert
              updateAvailable={updateAvailable}
              onDismiss={() => { this.updateAvailable = null; }}
              onViewDetails={this.openUpdates}
            />
          )}

          {installation?.usageReportUnanswered && PlatformAccess.canManagePlatform(user) ? <DashboardUsageReportInvitation onAnswered={this.usageReportAnswered} /> : null}

          {/* An installation with no theme and no plugins has nothing to report on yet, so it gets the
              steps that change that above the widgets. */}
          {installation?.isFresh ? (
            <DashboardGettingStarted steps={installation.steps || []} mode={String(installation.mode || '')} storefront={String(installation.storefront || '')} scope={installation.scope} />
          ) : null}

          {installation?.missing ? <DashboardMissingConfig items={installation.missing} /> : null}

          {/* Every panel below is a widget each person arranges for themselves — see DashboardWidgetBoard. */}
          <DashboardWidgetBoard
            systemWidgets={DashboardSystemWidgets.definitions({
              activity,
              loadingActivity,
              scope: installation?.scope,
              slots,
              onViewActivity: () => this.router.push(AdminConstants.ROUTES.ACTIVITY),
              onNavigateFramework: () => this.router.push(AdminConstants.ROUTES.SETTINGS.FRAMEWORK),
            })}
          />
        </div>

        {/* Premium Footer */}
        <DashboardFooter platformName={platformName} />
      </div>
    );
  }
}
