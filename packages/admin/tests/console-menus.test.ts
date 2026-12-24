import { describe, expect, it } from 'vitest';
import { ConsoleMenus } from '@/app/services/console-menus';

describe('ConsoleMenus', () => {
  const user = { roles: ['admin'] };
  const system = (label: string, path: string, group = 'Platform') => ({ label, path, group, pluginSlug: 'system', icon: 'Box' });
  const settings = (children: any[] = []) => ({ ...system('Settings', '/settings', 'System'), children });
  const site = [system('Dashboard', '/', 'Core'), { label: 'Orders', path: '/orders', group: 'Shop', pluginSlug: 'shop' }, system('Users', '/users'), settings()];
  const platform = [system('Plugins', '/plugins'), settings([{ label: 'Security', path: '/settings/security' }, { label: 'Updates', path: '/settings/updates' }])];
  const paths = (pages: any[] | null | undefined) => (pages || []).map((page) => page.path);

  it('draws the same two parts from either side', () => {
    const fromSite = ConsoleMenus.of({ menuItems: site, secondaryPanel: null, counterpart: { menu: platform, secondaryPanel: null }, plugins: [] }, false, user);
    const fromPlatform = ConsoleMenus.of({ menuItems: platform, secondaryPanel: null, counterpart: { menu: site, secondaryPanel: null }, plugins: [] }, true, user);
    expect(paths(fromPlatform.site?.sections)).toEqual(paths(fromSite.site?.sections));
    expect(paths(fromPlatform.platform)).toEqual(paths(fromSite.platform));
    expect(paths(fromSite.site?.sections)).toEqual(expect.arrayContaining(['/', '/orders']));
    expect(paths(fromSite.site?.sections)).not.toContain('/users');
    expect(paths(fromSite.site?.settingsPages)).toContain('/users');
  });

  it("leads the platform's pages with Updates", () => {
    const menus = ConsoleMenus.of({ menuItems: site, secondaryPanel: null, counterpart: { menu: platform, secondaryPanel: null }, plugins: [] }, false, user);
    expect(paths(menus.platform)[0]).toBe('/settings/updates');
    expect(paths(menus.platform)).toEqual(expect.arrayContaining(['/plugins', '/settings/security']));
  });

  it("lists a shared area's own pages under Settings, not the area", () => {
    const area = { label: 'Platform', path: '/privacy', group: 'Platform', pluginSlug: 'privacy', isArea: true, isGroup: true, children: [{ label: 'Privacy', path: '/privacy', pluginSlug: 'privacy' }, { label: 'Banner', path: '/privacy/banner', pluginSlug: 'privacy' }] };
    const menus = ConsoleMenus.of({ menuItems: [...site, area], secondaryPanel: null, counterpart: null, plugins: [] }, false, user);
    const labels = (menus.site?.settingsPages || []).map((page) => page.label);
    expect(labels).toEqual(expect.arrayContaining(['Privacy', 'Banner']));
    expect(labels).not.toContain('Platform');
  });

  it('keeps one whole menu when there is no other scope to show', () => {
    const menus = ConsoleMenus.of({ menuItems: site, secondaryPanel: null, counterpart: null, plugins: [] }, false, user);
    expect(menus.platform).toBeNull();
    expect(paths(menus.site?.sections)).toContain('/orders');
  });

  it("has only the platform's part on a platform page with no site behind it", () => {
    const menus = ConsoleMenus.of({ menuItems: platform, secondaryPanel: null, counterpart: null, plugins: [] }, true, user);
    expect(menus.site).toBeNull();
    expect(paths(menus.platform)).toContain('/plugins');
  });

  it('knows whether Updates can be opened from here', () => {
    const own = (menuItems: any[], counterpart: any = null) => ({ menuItems, secondaryPanel: null, counterpart, plugins: [] });
    expect(ConsoleMenus.reachesUpdates(own(site, { menu: platform, secondaryPanel: null }), user)).toBe(true);
    expect(ConsoleMenus.reachesUpdates(own(platform), user)).toBe(true);
    expect(ConsoleMenus.reachesUpdates(own(site), user)).toBe(false);
  });
});
