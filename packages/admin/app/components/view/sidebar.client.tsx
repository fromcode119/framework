import { ReactElement } from 'react';
import { Platform, bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons, Slot } from '@fromcode119/react';
import { AdminScopeHeaderConstants, ConsoleMountUtils, ConsoleScopeHeaders } from '@fromcode119/core/client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { NavUtils } from '@/lib/nav-utils';
import { AdminPathUtils } from '@/lib/admin-path';
import { AdminComponent } from '@/components/view/admin-component.client';
import { ConsoleSiteState } from '@/lib/tenants/console-site-state';
import { SidebarMenuService } from '@/app/services/sidebar-menu-service';
import { DashboardDataService } from '@/app/services/dashboard-data-service';
import { IConsoleMenuColumn } from '@/app/interfaces/console-menu-column.interface';
import { SidebarSiteHeader } from '@/app/sidebar-site-header';
import { SiteSwitcher } from '@/app/components/view/site-switcher.client';
import { SidebarNavGroups } from '@/app/sidebar-nav-groups';
import { SidebarAccountCard } from '@/app/components/view/sidebar-account-card.client';
import { SidebarNotifications } from '@/app/components/view/sidebar-notifications.client';
import { SidebarMiniToggle } from '@/app/sidebar-mini-toggle';
import { CommandPalette } from '@/components/ui/view/command-palette.client';
import { PaletteSearch } from '@/app/services/palette-search';
import { IPaletteRow } from '@/app/services/interfaces/palette-row.interface';
import { SidebarSearch } from '@/app/sidebar-search.client';
import { FeaturePageLink } from '@/components/features/feature-page-link';
import { FeaturesApiClient } from '@/components/features/features-api-client';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { NavShortcuts } from '@/lib/nav-shortcuts';

export class Sidebar extends AdminComponent {
  @prop declare isOpen: boolean;
  @prop declare onClose: () => void;
  @prop declare isMini: boolean;
  @prop declare onMiniToggle: () => void;
  @prop declare onActiveContextChange: (contextId: string) => void;
  /** The site this console is on and the ones it can go to; null until the api answers. */
  @prop declare site: ConsoleSiteState | null;
  /** The menu's two parts: the open site's, and the platform's pages (null where there is no such part). */
  @prop declare menus: { site: IConsoleMenuColumn | null; platform: any[] | null };
  @prop declare activePrimaryPathOverride: string;
  @prop declare activeChildPathOverride: string;

  /** What the menu's search holds. */
  @state query = '';
  @state private paletteOpen = false;
  @state private paletteQuery = '';
  @state private paletteRecords: IPaletteRow[] = [];
  @state private paletteFeatures: IConsoleFeature[] = [];
  private recordsTimer = 0;
  @state private updateWaits = false;

  @bound private openPalette(): void { this.showPalette(''); }
  /** What was typed in the menu's search, carried into the big one, which finds records too. */
  @bound private searchEverywhere(): void { this.showPalette(this.query.trim()); }
  private showPalette(query: string): void {
    this.setPaletteQuery(query);
    this.paletteOpen = true;
    void this.readFeatures();
  }

  /** Read at each opening, and only where the menu has the page they are chosen on. */
  private async readFeatures(): Promise<void> {
    const page = (this.menus.site?.settingsPages || []).some((one: any) => NavUtils.normalizePath(one?.path) === FeaturePageLink.PAGE);
    this.paletteFeatures = page ? await FeaturesApiClient.ofSite() : [];
  }
  @bound private closePalette(): void { this.paletteOpen = false; }
  @bound private setPaletteQuery(query: string): void {
    this.paletteQuery = query;
    this.paletteRecords = [];
    this.findRecords();
  }

  /** Opens a page of either part. One in the other part than the open page's is a whole new document. */
  private go(path: string, mount: string): void {
    // Another address of the very page that is open would not open it again.
    const isOpenPage = path.includes('?') && NavUtils.normalizePath(path) === NavUtils.normalizePath(this.pathname);
    if (mount === ConsoleMountUtils.current() && !isOpenPage) this.router.push(path);
    else window.location.assign(AdminPathUtils.toBrowserPath(path, mount));
  }

  private get siteMount(): string {
    return AdminScopeHeaderConstants.siteMount(ConsoleMountUtils.current());
  }

  private get platformMount(): string {
    return AdminScopeHeaderConstants.platformMount(ConsoleMountUtils.current());
  }

  /** What the big search offers: the pages that match, then the site's features, then the records. */
  private get paletteRows(): Array<{ id: string; label: string; hint?: string; onSelect: () => void }> {
    const pages = PaletteSearch.pages({ menus: this.menus, siteRows: this.siteRows, collections: this.pluginRuntime.collections, siteMount: this.siteMount, platformMount: this.platformMount }, this.paletteQuery);
    return [...pages, ...PaletteSearch.features(this.paletteFeatures, this.paletteQuery, this.siteMount), ...this.paletteRecords].map((row) => ({
      id: row.id, label: row.label, hint: row.hint,
      onSelect: () => { this.closePalette(); this.go(row.path, row.mount); },
    }));
  }

  /** Records are asked for once typing rests; an answer to words since changed is dropped. */
  private findRecords(): void {
    window.clearTimeout(this.recordsTimer);
    const query = this.paletteQuery;
    this.recordsTimer = window.setTimeout(async () => {
      const found = await PaletteSearch.records(query, this.pluginRuntime.collections, this.siteMount);
      if (query === this.paletteQuery) this.paletteRecords = found;
    }, PaletteSearch.REST_MS);
  }

  /** The site's sections and its Settings: the rows a letter opens. */
  private get siteRows(): any[] {
    const { site } = this.menus;
    return [...(site?.sections || []), site?.settings].filter(Boolean);
  }

  /** Asked from a site's page only: on the platform's own the row is open and the Updates page says it. */
  private updateAsked = false;

  private async askForUpdate(): Promise<void> {
    if (this.updateAsked || !this.menus.platform?.length || AdminPathUtils.isPlatformPage()) return;
    this.updateAsked = true;
    this.updateWaits = Boolean(await DashboardDataService.fetchUpdate(ConsoleScopeHeaders.platform()));
  }

  @bound private setQuery(query: string): void {
    this.query = query;
  }

  /** Previous `document.body.style.overflow` while the mobile scroll lock is engaged. */
  private lockedBodyOverflow: string | null = null;
  private lastNotifiedContextId: string | null = null;

  componentDidMount(): void {
    this.syncBodyScrollLock();
    this.notifyActiveContext();
    void this.askForUpdate();
    if (Platform.isBrowser) window.addEventListener('keydown', this.navigateByKey);
  }

  componentDidUpdate(prevProps: Record<string, unknown>): void {
    if (prevProps.isOpen !== this.isOpen) this.syncBodyScrollLock();
    this.notifyActiveContext();
    void this.askForUpdate();
  }

  componentWillUnmount(): void {
    this.releaseBodyScrollLock();
    if (Platform.isBrowser) window.removeEventListener('keydown', this.navigateByKey);
    window.clearTimeout(this.leaderTimer);
    window.clearTimeout(this.recordsTimer);
  }

  /** Whether G was pressed just now, so the next letter is a section rather than a letter of a word. */
  private leaderArmed = false;
  private leaderTimer = 0;

  /**
   * G, then a section's letter. The leader is forgotten after a moment, so a G pressed by accident
   * never swallows the key after it; anything typed into a field is the operator's and passes through.
   */
  @bound private navigateByKey(event: globalThis.KeyboardEvent): void {
    // Here and not in the search field, which a collapsed menu does not draw.
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.openPalette();
      return;
    }
    if (NavShortcuts.isTyping(event.target, event)) return;
    if (this.leaderArmed) {
      this.disarmLeader();
      const path = NavShortcuts.pathFor(this.shortcuts, event.code);
      if (!path) return;
      event.preventDefault();
      this.go(path, this.siteMount);
      return;
    }
    if (event.code !== NavShortcuts.LEADER) return;
    event.preventDefault();
    this.leaderArmed = true;
    this.leaderTimer = window.setTimeout(() => { this.leaderArmed = false; }, NavShortcuts.WINDOW_MS);
  }

  private disarmLeader(): void {
    window.clearTimeout(this.leaderTimer);
    this.leaderArmed = false;
  }

  /** The letter each section of the menu answers to, derived from the menu the operator actually has. */
  private get shortcuts(): Map<string, string> {
    return NavShortcuts.assign(this.siteRows);
  }

  // Lock body scroll on mobile when sidebar is open so the page doesn't scroll
  // behind the overlay. On desktop the sidebar is always visible (lg:translate-x-0)
  // so isOpen is only ever true from the mobile burger button.
  private syncBodyScrollLock(): void {
    if (!this.isOpen) {
      this.releaseBodyScrollLock();
      return;
    }
    if (this.lockedBodyOverflow !== null) return;
    const mq = Platform.isBrowser ? window.matchMedia('(min-width: 1024px)') : null;
    if (mq?.matches) return;
    this.lockedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }

  private releaseBodyScrollLock(): void {
    if (this.lockedBodyOverflow === null) return;
    document.body.style.overflow = this.lockedBodyOverflow;
    this.lockedBodyOverflow = null;
  }

  private notifyActiveContext(): void {
    const contextId = this.activePrimaryContextId;
    if (contextId === this.lastNotifiedContextId) return;
    this.lastNotifiedContextId = contextId;
    this.onActiveContextChange?.(contextId);
  }

  private get pluginRuntime(): any {
    return this.runtime?.plugins ?? {};
  }

  private get pathnameValue(): string {
    return this.pathname || '';
  }

  private get normalizedActivePrimaryPathOverride(): string {
    return NavUtils.normalizePath(this.activePrimaryPathOverride);
  }

  // Child-level active path (honours secondary-panel sourcePaths) — resolves to a CHILD route (e.g.
  // /<plugin>/<group>) so a sub-page like /<plugin>/<group>-detail highlights the right child, not the
  // closest-prefix sibling. The primary override above stays group-level (e.g. /<plugin>) for expansion.
  private get normalizedActiveChildPathOverride(): string {
    return NavUtils.normalizePath(this.activeChildPathOverride);
  }

  private get authorizedMenuItems(): any[] {
    return SidebarMenuService.authorizeMenuItems(this.pluginRuntime.menuItems, this.auth?.user);
  }

  private get activePrimaryContextId(): string {
    return SidebarMenuService.resolvePrimaryContextId(this.authorizedMenuItems, this.pathnameValue);
  }

  render(): ReactElement {
    // Open is the phone's drawer, opened from the menu button: it is always the full menu, whatever the
    // desktop's collapsed setting is.
    const isMini = this.isMini && !this.isOpen;

    return (
      <aside className={`fc-nav fixed inset-y-0 start-0 z-[200] ${isMini ? 'w-14' : 'w-60'} transform ${this.isOpen ? 'translate-x-0' : '-translate-x-full rtl:translate-x-full lg:rtl:translate-x-0'} transition-all duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 flex flex-col overflow-hidden`}>
        <SidebarSiteHeader isMini={isMini} onClose={this.onClose} onCollapse={this.onMiniToggle} notifications={<SidebarNotifications isMini compact />}>
          <SiteSwitcher site={this.site} isMini={isMini} />
        </SidebarSiteHeader>
        {!isMini && <SidebarSearch query={this.query} onQuery={this.setQuery} onPalette={this.openPalette} onSubmit={this.searchEverywhere} />}
        <CommandPalette open={this.paletteOpen} onClose={this.closePalette} query={this.paletteQuery} onQuery={this.setPaletteQuery} items={this.paletteRows}
          placeholder={AdminI18n.t('shell.nav.search')} empty={AdminI18n.t('shell.nav.noMatches', { query: this.paletteQuery })} />

        <nav className={`fc-nav__scroll flex-1 min-h-0 ${isMini ? 'px-2' : 'px-3'} overflow-y-auto overscroll-contain scrollbar-hide`}>
          {!isMini && !this.query && <Slot name="admin.layout.sidebar.top" />}
          <SidebarNavGroups
            isMini={isMini}
            pathname={this.pathnameValue}
            site={this.menus.site}
            platform={this.menus.platform}
            onPlatform={AdminPathUtils.isPlatformPage()}
            siteMount={this.siteMount}
            platformMount={this.platformMount}
            updateWaits={this.updateWaits}
            normalizedActivePrimaryPathOverride={this.normalizedActivePrimaryPathOverride}
            normalizedActiveChildPathOverride={this.normalizedActiveChildPathOverride}
            onClose={this.onClose}
            query={isMini ? '' : this.query}
            onSearchEverywhere={this.searchEverywhere}
            shortcuts={this.shortcuts}
            beforeSettings={!isMini ? <Slot name="admin.layout.sidebar.bottom" /> : null}
          />
        </nav>

        <div className="shrink-0">
          {isMini ? <SidebarNotifications isMini /> : null}
          <SidebarAccountCard isMini={isMini} />
          {isMini ? <SidebarMiniToggle isMini={isMini} onMiniToggle={this.onMiniToggle} /> : null}
        </div>
      </aside>
    );
  }
}
