import { describe, expect, it } from 'vitest';
import { PluginFirstPage } from '@/components/plugins/plugin-first-page';

describe('PluginFirstPage', () => {
  it("is the first page of the plugin's own menu, inside a shared area too", () => {
    const menu = [
      { path: '/orders', pluginSlug: 'shop' },
      { path: '/shop', pluginSlug: 'gifts', isGroup: true, children: [{ path: '/shop/x', pluginSlug: 'shop' }, { path: '/gifts/calendars', pluginSlug: 'gifts' }] },
    ];
    expect(PluginFirstPage.of(menu, 'gifts')).toBe('/gifts/calendars');
    expect(PluginFirstPage.of([{ path: '/gifts', pluginSlug: 'gifts' }], 'gifts')).toBe('');
  });
});
