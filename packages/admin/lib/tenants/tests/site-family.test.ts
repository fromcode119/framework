import { describe, expect, it } from 'vitest';
import { SiteFamily } from '@/lib/tenants/site-family';
import { TenantOption } from '@/lib/tenants/tenant-option';

describe('SiteFamily', () => {
  const sites = TenantOption.fromList([
    { id: 'z', slug: 'zed', address: 'zed.test' },
    { id: 'main', slug: 'shop-ie', address: 'shop.test' },
    { id: 'fr', slug: 'shop-fr', address: 'shop.test/fr', under: 'main' },
    { id: 'de', slug: 'shop-de', address: 'shop.test/de', under: 'main' },
    { id: 'try', slug: 'trial', address: 'trial.shop.test', under: 'main' },
    { id: 'ws', slug: 'acme', kind: 'workspace', address: '', under: 'main' },
    { id: 'lost', slug: 'lost', address: 'lost.test', under: 'not-listed' },
  ]);

  it('lists main sites by address, and one whose main site is not in the list as a main one', () => {
    expect(SiteFamily.of(sites).map((family) => [family.main.id, family.size])).toEqual([['lost', 1], ['main', 5], ['z', 1]]);
  });

  it('keeps the paths of the main address apart from everything else it holds', () => {
    const family = SiteFamily.of(sites).find((entry) => entry.main.id === 'main')!;
    expect(family.paths.map((site) => family.pathOf(site))).toEqual(['/de', '/fr']);
    expect(family.others.map((site) => site.id)).toEqual(['ws', 'try']);
  });
});
