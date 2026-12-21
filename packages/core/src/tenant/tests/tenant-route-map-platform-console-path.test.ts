import { describe, expect, it } from 'vitest';
import { GatewayTarget } from '@core/tenant/gateway-target';
import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantRouteMap } from '@core/tenant/tenant-route-map';

describe('TenantRouteMap — the platform console on a path of the frontend host', () => {
  it('keeps the host on the frontend and mounts the console at the admin path', () => {
    const map = TenantRouteMap.build([], { admin: 'https://shop.example/admin/', frontend: 'https://shop.example' });
    const route = map.resolve('shop.example');
    expect(route?.target).toBe(GatewayTarget.FRONTEND);
    expect(route?.consolePath).toBe('/admin');
    expect(route?.consoleRequestPath('/admin/settings')).toBe('/settings');
  });

  it('routes a console on its own host to the admin, unmounted', () => {
    const map = TenantRouteMap.build([], { admin: 'https://admin.example', frontend: 'https://shop.example' });
    expect(map.resolve('admin.example')?.target).toBe(GatewayTarget.ADMIN);
    expect(map.resolve('shop.example')?.consolePath).toBe('');
  });

  it('survives the wire format the gateway reads', () => {
    const built = TenantRouteMap.build([], { admin: 'https://shop.example/admin', frontend: 'https://shop.example' });
    const read = TenantRouteMap.fromJson(JSON.parse(JSON.stringify(built.toJSON())));
    expect(read.resolve('shop.example')?.consolePath).toBe('/admin');
  });

  // A single-site deployment that became its own first site: the site takes the host, and the console
  // its Admin URL names must stay there — it is the console that lists every other site. Dropping it
  // made the console vanish behind the storefront with nothing in settings saying so.
  it('keeps the console the Admin URL names on a site that took the platform storefront host', () => {
    const site = TenantRecord.from({ id: 'shop', slug: 'shop', primary_host: 'shop.example', state: 'active', visibility: 'public', kind: 'site' });
    const route = TenantRouteMap.build([site], { admin: 'https://shop.example/admin', frontend: 'https://shop.example' }).resolve('shop.example');
    expect(route?.tenantId).toBe('shop');
    expect(route?.target).toBe(GatewayTarget.FRONTEND);
    expect(route?.consolePath).toBe('/admin');
  });

  it("lets the site's own console path win over the platform's", () => {
    const site = TenantRecord.from({ id: 'shop', slug: 'shop', primary_host: 'shop.example', state: 'active', visibility: 'public', kind: 'site', console_path: '/team' });
    const route = TenantRouteMap.build([site], { admin: 'https://shop.example/admin', frontend: 'https://shop.example' }).resolve('shop.example');
    expect(route?.consolePath).toBe('/team');
  });

  it("never mounts the platform console on a site host the Admin URL does not name", () => {
    const site = TenantRecord.from({ id: 'other', slug: 'other', primary_host: 'other.example', state: 'active', visibility: 'public', kind: 'site' });
    const route = TenantRouteMap.build([site], { admin: 'https://shop.example/admin', frontend: 'https://shop.example' }).resolve('other.example');
    expect(route?.tenantId).toBe('other');
    expect(route?.consolePath).toBe('');
  });
});
