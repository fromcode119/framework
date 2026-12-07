import { afterEach, describe, expect, it } from 'vitest';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminNavText } from '@/lib/i18n/admin-nav-text';

/**
 * The settings menu lists menu entries and panel entries side by side. It named every one as a menu
 * entry, and a panel entry has no `nav.items` key, so a Bulgarian console read "General", "Security"
 * and "Updates" beside "Потребители" and "Плъгини".
 */
describe('AdminNavText.label', () => {
  afterEach(() => AdminI18n.setLocale('en'));

  it("names a framework panel entry from the console's panel words", () => {
    AdminI18n.setLocale('bg');
    expect(AdminNavText.label({ id: 'general', label: 'General', path: '/settings/general', sourcePlugin: 'system' })).toBe('Общи');
    expect(AdminNavText.label({ id: 'updates', label: 'Updates', path: '/settings/updates', sourcePlugin: 'system' })).toBe('Обновления');
  });

  it('never names a Bulgarian settings page like the Platform area of the menu', () => {
    // "Framework" read "Платформа", the same word as the Platform area two rows above it.
    AdminI18n.setLocale('bg');
    expect(AdminNavText.label({ id: 'framework', label: 'Framework', path: '/settings/framework', sourcePlugin: 'system' }))
      .not.toBe(AdminNavText.group('Platform'));
  });

  it('still names a menu entry from the menu words', () => {
    AdminI18n.setLocale('bg');
    expect(AdminNavText.label({ label: 'Users', path: '/users' })).toBe(AdminNavText.menuLabel({ label: 'Users', path: '/users' }));
  });

  it("keeps a plugin's panel entry as the plugin worded it", () => {
    AdminI18n.setLocale('bg');
    expect(AdminNavText.label({ id: 'general', label: 'Магазин', path: '/settings/shop', sourcePlugin: 'shop' })).toBe('Магазин');
  });
});
