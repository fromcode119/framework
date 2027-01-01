import { ReactNode } from 'react';

import { PureReactor, prop } from '@fromcode119/react-class-components';
import { Icon } from '@/components/view/icon.client';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { SearchWords } from '@/lib/search-words';
import { NavUtils } from '@/lib/nav-utils';
import { NavItem } from '@/app/components/view/sidebar-nav-item.client';
import { IConsoleMenuColumn } from '@/app/interfaces/console-menu-column.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminNavText } from '@/lib/i18n/admin-nav-text';

/**
 * The console's menu: one column that is always whole. The site's sections with no group headings, then,
 * under a line, Settings and (for whoever runs the platform) Platform.
 *
 * Settings and Platform open their pages under their own row: by themselves while you are inside them, and
 * by a click on the row, which opens or shuts the list and leaves the page as it is. They
 * used to take the place of the menu, so opening one made the site's own sections disappear. A section's
 * own entries are drawn the same way. Nothing is hidden: every page is one click from the row that holds it.
 */
export class SidebarNavGroups extends PureReactor {
  @prop declare isMini?: boolean;
  @prop declare pathname: string;
  /** The site's menu; null on a platform page with no site behind it. */
  @prop declare site: IConsoleMenuColumn | null;
  /** The platform's pages; null where there is no such part. */
  @prop declare platform: any[] | null;
  /** The open page is one of the platform's. */
  @prop declare onPlatform: boolean;
  /** The console mounts of the two parts; a row leads into its own. */
  @prop declare siteMount: string;
  @prop declare platformMount: string;
  /** An update of the platform waits: said on the Platform row while it is shut. */
  @prop declare updateWaits?: boolean;
  @prop declare normalizedActivePrimaryPathOverride: string;
  @prop declare normalizedActiveChildPathOverride: string;
  @prop declare onClose?: () => void;
  /** Rendered between the sections and Settings (the `admin.layout.sidebar.bottom` slot). */
  @prop declare beforeSettings?: ReactNode;
  /** What the menu's search holds; while it holds anything the menu is the pages whose names match. */
  @prop declare query?: string;
  /** Opens the big search with the words typed here: records are found there, never in the menu. */
  @prop declare onSearchEverywhere?: () => void;
  /** The letter each section answers to after G, keyed by its address; drawn on the row. */
  @prop declare shortcuts?: Map<string, string>;

  /** Whether the page on screen is one of `pages`, or a record under one. */
  private holdsOpenPage(pages: any[]): boolean {
    const here = NavUtils.normalizePath(this.pathname);
    return pages.some((item) => {
      const path = NavUtils.normalizePath(item?.path);
      return Boolean(path) && path !== '/' && (here === path || here.startsWith(`${path}/`));
    });
  }

  private isActive(item: any, siblings: any[]): boolean {
    if (this.onPlatform) return false;
    const override = this.normalizedActivePrimaryPathOverride;
    if (override) return NavUtils.normalizePath(item.path) === override;
    return NavUtils.isPathActive(this.pathname, item.path, siblings.map((entry) => entry.path));
  }

  private renderSection(item: any, siblings: any[]): ReactNode {
    return (
      <NavItem
        key={`${item.pluginSlug || 'system'}-${item.path}`}
        icon={<Icon name={item.icon || 'Package'} size={18} />}
        label={AdminNavText.label(item)}
        href={item.path}
        mount={this.siteMount}
        active={this.isActive(item, siblings)}
        onClick={this.onClose}
        // A section shows the rows it declares and nothing else; its other pages are in the big search.
        children={item.children}
        isMini={this.isMini}
        pluginSlug={item.pluginSlug}
        shortcut={this.shortcuts?.get(NavUtils.normalizePath(item.path)) || ''}
        activePathOverride={this.onPlatform ? '' : this.normalizedActiveChildPathOverride || this.normalizedActivePrimaryPathOverride}
      />
    );
  }

  /** A row that opens its pages as one list under it. */
  private renderList(row: { key: string; label: string; icon: string; pages: any[]; mount: string; open: boolean; shortcut?: string; notice?: string }): ReactNode {
    return (
      <NavItem
        key={row.key}
        icon={<Icon name={row.icon} size={18} />}
        label={row.label}
        href={row.pages[0].path}
        mount={row.mount}
        active={row.open}
        onClick={this.onClose}
        children={row.pages}
        expands
        notice={row.notice}
        isMini={this.isMini}
        shortcut={row.shortcut}
      />
    );
  }

  /** Every page the menu reaches, in either part, whose name holds the words typed. */
  private renderMatches(query: string): ReactNode {
    const typed = new SearchWords(query);
    const seen = new Set<string>();
    const site = [...(this.site?.sections || []), ...(this.site?.settings ? [this.site.settings] : []), ...(this.site?.settingsPages || [])]
      .flatMap((item) => [item, ...(item.children || []).map((child: any) => ({ ...child, icon: child.icon || item.icon, pluginSlug: child.pluginSlug || item.pluginSlug }))]);
    const further = (this.site?.searchPages || []).map(({ page, section }: any) => ({ ...page, icon: page.icon || section?.icon }));
    const pages = [...[...site, ...further].map((item) => ({ item, mount: this.siteMount })), ...(this.platform || []).map((item) => ({ item, mount: this.platformMount }))]
      .filter(({ item, mount }) => {
        const path = NavUtils.normalizePath(item.path);
        const key = `${mount}|${path}`;
        if (!path || seen.has(key) || !typed.in(AdminNavText.label(item))) return false;
        seen.add(key);
        return true;
      });
    return (
      <div className="fc-nav-list">
        {pages.length ? null : <p className="fc-nav-empty">{AdminI18n.t('shell.nav.noMatches', { query: query.trim() })}</p>}
        {pages.map(({ item, mount }) => (
          <NavItem key={`${mount}|${item.path}`} icon={<Icon name={item.icon || 'Package'} size={18} />} label={AdminNavText.label(item)} href={item.path} mount={mount}
            active={(mount === this.platformMount) === this.onPlatform && NavUtils.normalizePath(this.pathname) === NavUtils.normalizePath(item.path)} onClick={this.onClose} />
        ))}
        {this.onSearchEverywhere ? (
          <button type="button" className="fc-nav-item" onClick={this.onSearchEverywhere}>
            <span className="fc-nav-item__icon"><Icon name="Search" size={18} /></span>
            <span className="fc-nav-item__label">{AdminI18n.t('shell.nav.searchEverywhere', { query: query.trim() })}</span>
          </button>
        ) : null}
      </div>
    );
  }

  render(): ReactNode {
    const { site, platform } = this;
    if (this.query?.trim()) return this.renderMatches(this.query);

    const sections = site?.sections || [];
    const settingsPages = site?.settingsPages || [];
    return (
      <>
        <div className="fc-nav-list">{sections.map((item) => this.renderSection(item, sections))}</div>
        {this.beforeSettings}
        {settingsPages.length || platform?.length ? (
          <div className={`fc-nav-list fc-nav-list--apart${sections.length ? '' : ' fc-nav-list--first'}`}>
            {settingsPages.length && site?.settings ? this.renderList({
              key: 'settings', label: AdminNavText.menuLabel(site.settings), icon: site.settings.icon || 'Settings', pages: settingsPages, mount: this.siteMount,
              open: !this.onPlatform && this.holdsOpenPage([site.settings, ...settingsPages]),
              shortcut: this.shortcuts?.get(NavUtils.normalizePath(AdminConstants.ROUTES.SETTINGS.ROOT)) || '',
            }) : null}
            {/* Without Settings, the upkeep pages this person may open are rows of their own. */}
            {site && !site.settings ? settingsPages.map((item) => this.renderSection(item, settingsPages)) : null}
            {platform?.length ? this.renderList({
              key: 'platform', label: AdminI18n.t('shell.site.platform'), icon: 'Server', pages: platform, mount: this.platformMount, open: this.onPlatform,
              notice: this.updateWaits ? AdminI18n.t('shell.nav.updateWaits') : '',
            }) : null}
          </div>
        ) : null}
      </>
    );
  }
}
