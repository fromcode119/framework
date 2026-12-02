import { describe, expect, it } from 'vitest';
import { TenantRecord, TenantRouteMap } from '@fromcode119/core';
import { PlatformGateway } from '@cli/services/platform-gateway';

const site = TenantRecord.from({
  id: 'acme', slug: 'acme', primary_host: 'acme.test', host_aliases: '["www.acme.test","shop.acme.test"]', state: 'active', kind: 'site',
  host_roles: '{"www.acme.test":"redirect","acme.test":"redirect"}',
});
const map = TenantRouteMap.fromJson(TenantRouteMap.build([site], {}).toJSON());

describe('a host set to redirect to the primary host', () => {
  it('is carried on the routing map; the primary host and an ordinary alias serve themselves', () => {
    expect(map.resolve('www.acme.test')?.redirectHost).toBe('acme.test');
    expect(map.resolve('acme.test')?.redirectHost).toBe('');
    expect(map.resolve('shop.acme.test')?.redirectHost).toBe('');
    expect(map.siteHosts()).toEqual(['acme.test']);
    expect(site.storefrontHosts()).toEqual(['acme.test', 'shop.acme.test']);
  });

  it('answers 308 with the same path and query, without asking the app', async () => {
    const http = await import('http');
    process.env.PORT = '0';
    const gateway = new PlatformGateway({ watch: () => undefined, unwatch: () => undefined, refresh: async () => map, resolveMap: async () => map, current: map, enabled: true, ageMs: 0 } as any);
    gateway.start();
    await gateway.listener!.listening;
    const answer = await new Promise<{ status?: number; location?: string }>((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: gateway.listener!.port, path: '/blog?page=2', headers: { host: 'www.acme.test', 'x-forwarded-proto': 'https' } },
        (res) => { res.resume(); resolve({ status: res.statusCode, location: res.headers.location }); }).on('error', reject);
    });
    await gateway.stop(0);
    expect(answer).toEqual({ status: 308, location: 'https://acme.test/blog?page=2' });
  });
});
