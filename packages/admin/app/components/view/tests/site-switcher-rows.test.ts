import { describe, expect, it } from 'vitest';
import { SiteSwitcherRows } from '@/app/components/view/site-switcher-rows';
import { TenantOption } from '@/lib/tenants/tenant-option';

describe('SiteSwitcherRows', () => {
  const [shop, book, hub] = TenantOption.fromList([
    { id: '1', slug: 'shop', primaryHost: 'shop.example.test' },
    { id: '2', slug: 'book', primaryHost: 'pages.example.test' },
    { id: '3', slug: 'hub', primaryHost: 'hub.example.test', kind: 'workspace', appearance: 'look' },
  ]) as [TenantOption, TenantOption, TenantOption];

  it('is one row for a site and marks the open one', () => {
    expect(SiteSwitcherRows.of(shop, shop, '').map((row) => [row.label, row.selected])).toEqual([['shop.example.test', true]]);
    expect(SiteSwitcherRows.of(book, shop, '')[0]!.selected).toBe(false);
  });

  it('is two rows for a workspace, of which only the console it was opened as is marked', () => {
    expect(SiteSwitcherRows.of(hub, hub, 'configure').map((row) => [row.mode, row.selected])).toEqual([['appearance', false], ['configure', true]]);
    expect(SiteSwitcherRows.of(hub, hub, 'appearance').map((row) => row.selected)).toEqual([true, false]);
  });

  it('marks the default console for a workspace opened without a choice, since that is the one drawn', () => {
    expect(SiteSwitcherRows.of(hub, hub, '').map((row) => [row.mode, row.selected])).toEqual([['appearance', false], ['configure', true]]);
  });

  it('finds a site by its name or its address, in the order of the addresses', () => {
    const find = (query: string) => SiteSwitcherRows.matching([shop, book, hub], query).map((site) => site.slug);
    expect(find('')).toEqual(['hub', 'book', 'shop']);
    expect(find(' SHOP ')).toEqual(['shop']);
    expect(find('pages.')).toEqual(['book']);
    expect(find('nothing')).toEqual([]);
  });

  it('finds a site that stands inside a main one, by the path it is shown at', () => {
    const sites = TenantOption.fromList([
      { id: '1', slug: 'main', primaryHost: 'main.example.test' },
      { id: '2', slug: 'main-de', primaryHost: 'de.example.test', address: 'main.example.test/de', under: '1' },
    ]);
    expect(SiteSwitcherRows.matching(sites, 'test/de').map((site) => site.slug)).toEqual(['main-de']);
  });
});
