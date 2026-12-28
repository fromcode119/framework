import { describe, expect, it } from 'vitest';
import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantRouteMap } from '@core/tenant/tenant-route-map';

describe('TenantRouteMap.siteHosts', () => {
  it('lists one frontend host per site, from the wire format the gateway reads', () => {
    const map = TenantRouteMap.fromJson({ routes: [
      { host: 'shop.example', target: 'frontend', tenantId: 'shop' },
      { host: 'www.shop.example', target: 'frontend', tenantId: 'shop' },
      { host: 'console.example', target: 'admin', tenantId: 'workspace' },
      { host: 'platform.example', target: 'frontend', tenantId: null },
    ] });
    expect(map.siteHosts()).toEqual(['shop.example']);
  });
});

describe('TenantRouteMap for a site with no host of its own', () => {
  const site = (row: Record<string, unknown>) => TenantRecord.from({ host_aliases: [], state: 'active', kind: 'site', visibility: 'public', circle_id: 'c1', ...row });
  const map = TenantRouteMap.fromJson(JSON.parse(JSON.stringify(TenantRouteMap.build([
    site({ id: 'main', slug: 'main', primary_host: 'shop.example' }),
    site({ id: 'german', slug: 'german', primary_host: null, public_address: 'shop.example/de' }),
  ], {}))));

  it('serves it under its path, through its name inside the platform', () => {
    expect(map.siteAt('shop.example', '/de/prices')?.siteHost).toBe('german.site.internal');
    expect(map.siteAt('shop.example', '/prices')).toBeNull();
    expect(map.resolve('de.shop.example')).toBeUndefined();
    expect(map.siteHosts()).toEqual(['shop.example', 'german.site.internal']);
  });
});
