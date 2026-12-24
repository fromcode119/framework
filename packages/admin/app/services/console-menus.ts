import { NavUtils } from '@/lib/nav-utils';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { ClientLayoutSectionPages } from '@/app/services/client-layout-section-pages';
import { SidebarMenuService } from '@/app/services/sidebar-menu-service';
import { IConsoleMenuColumn } from '@/app/interfaces/console-menu-column.interface';

/**
 * The console's one menu, made of two scopes' answers: the site's sections and settings, and the
 * platform's pages under them. Both are drawn whichever of the two the open page belongs to, so opening
 * one never takes the other away.
 */
export class ConsoleMenus {
  /**
   * `platform` is null when there is none to show: tenancy off, an account that does not run the platform,
   * a console bound to one site. The one menu there is then stays whole, platform pages and all.
   * `site` is null only on a platform page with no site behind it.
   */
  static of(source: { menuItems: any[]; secondaryPanel: any; counterpart?: { menu: any[]; secondaryPanel: any } | null; plugins: any }, onPlatform: boolean, user: any): { site: IConsoleMenuColumn | null; platform: any[] | null } {
    const own = { menuItems: source.menuItems, effectiveSecondaryPanel: source.secondaryPanel, plugins: source.plugins };
    const other = source.counterpart
      ? { menuItems: source.counterpart.menu, effectiveSecondaryPanel: source.counterpart.secondaryPanel, plugins: source.plugins }
      : null;
    if (onPlatform) return { site: other ? ConsoleMenus.column(other, user) : null, platform: ConsoleMenus.platformPages(ConsoleMenus.column(own, user)) };
    return { site: ConsoleMenus.column(own, user), platform: other ? ConsoleMenus.platformPages(ConsoleMenus.column(other, user)) : null };
  }

  /** Whether this console leads to the Updates page at all: one bound to a single site does not. */
  static reachesUpdates(source: Parameters<typeof ConsoleMenus.of>[0], user: any): boolean {
    const updates = NavUtils.normalizePath(AdminConstants.ROUTES.SETTINGS.UPDATES);
    const { site, platform } = ConsoleMenus.of(source, false, user);
    return [...(platform || []), ...(site?.settingsPages || [])].some((page) => NavUtils.normalizePath(page?.path) === updates);
  }

  private static column(state: { menuItems: any[]; effectiveSecondaryPanel: any; plugins: any }, user: any): IConsoleMenuColumn {
    const settingsPath = NavUtils.normalizePath(AdminConstants.ROUTES.SETTINGS.ROOT);
    const authorized = SidebarMenuService.authorizeMenuItems(state.menuItems || [], user);
    const isSettings = (item: any) => NavUtils.normalizePath(item?.path) === settingsPath;
    const settings = authorized.find(isSettings) ?? null;
    const { groupedMenu } = SidebarMenuService.buildGroupedMenu(authorized.filter((item) => !isSettings(item)));
    const { main, settingsArea } = SidebarMenuService.sections(groupedMenu, settingsPath);
    return {
      sections: main,
      settings,
      settingsPages: ConsoleMenus.unique([
        ...(settings?.children || []),
        ...ConsoleMenus.withActivity(ConsoleMenus.areaPages(settingsArea), user),
        ...ClientLayoutSectionPages.of(settingsPath, state, user),
      ]),
      searchPages: ClientLayoutSectionPages.everySection(state, user),
    };
  }

  /** The platform's pages as one list. Updates leads it: it is the one that asks for something. */
  private static platformPages(column: IConsoleMenuColumn): any[] {
    const updates = NavUtils.normalizePath(AdminConstants.ROUTES.SETTINGS.UPDATES);
    const first = (item: any) => (NavUtils.normalizePath(item.path) === updates ? 0 : 1);
    return [...column.settingsPages].sort((a, b) => first(a) - first(b));
  }

  /**
   * An area plugins share is one row above Settings; inside this flat list it stands for its own pages.
   * As a row it read "Platform" beside the menu's own Platform and opened whichever page came first.
   */
  private static areaPages(items: any[]): any[] {
    return items.flatMap((item) => (item?.isArea && item.children?.length ? item.children : [item]));
  }

  /** Activity is the console's own page for administrators; it is added when the metadata did not list it. */
  private static withActivity(items: any[], user: any): any[] {
    const activity = NavUtils.normalizePath(AdminConstants.ROUTES.ACTIVITY);
    if (!user?.roles?.includes('admin') || items.some((item) => NavUtils.normalizePath(item.path) === activity)) return items;
    return [...items, { label: AdminI18n.t('nav.items.activity'), path: AdminConstants.ROUTES.ACTIVITY, icon: 'Activity', pluginSlug: 'system' }];
  }

  private static unique(pages: any[]): any[] {
    const seen = new Set<string>();
    return pages.filter((page) => {
      const path = NavUtils.normalizePath(page?.path);
      if (!path || seen.has(path)) return false;
      seen.add(path);
      return true;
    });
  }
}
