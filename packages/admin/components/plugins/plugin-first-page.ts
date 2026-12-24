import { NavUtils } from '@/lib/nav-utils';

/**
 * The page a plugin's bare address stands for when the plugin draws none there itself: the first one its
 * menu lists. A plugin made only of lists, or whose pages all have names, answered its own address with an
 * empty screen.
 */
export class PluginFirstPage {
  static of(menuItems: any[], pluginSlug: string): string {
    const root = NavUtils.normalizePath(`/${pluginSlug}`);
    const pages = PluginFirstPage.flatten(menuItems)
      .filter((item) => String(item?.pluginSlug || '') === pluginSlug)
      .map((item) => String(item?.path || ''))
      .filter((path) => path.startsWith('/') && !path.startsWith('/#') && NavUtils.normalizePath(path) !== root);
    return pages[0] || '';
  }

  /** The rows that are pages: a group is its children, never the page it borrows its address from. */
  private static flatten(items: any[]): any[] {
    return (items || []).flatMap((item) => (item?.isGroup && item.children?.length ? PluginFirstPage.flatten(item.children) : [item, ...PluginFirstPage.flatten(item?.children)]));
  }
}
