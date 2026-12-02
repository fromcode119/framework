import { describe, expect, it } from 'vitest';
import { ApiVersionUtils, TenantRecord, TenantRouteMap } from '@fromcode119/core';
import { GatewayApiHostPath } from '@cli/services/gateway/gateway-api-host-path';
import { PlatformGateway } from '@cli/services/platform-gateway';
import { GatewayRouteRules } from '@cli/services/gateway/gateway-route-rules';

const targets = { api: 'http://api:3000', admin: 'http://admin:3000', frontend: 'http://frontend:3000' };
const site = TenantRecord.from({ id: 'acme', slug: 'acme', primary_host: 'acme.test', host_aliases: '["api.acme.test"]', state: 'active', kind: 'site' });
const workspace = TenantRecord.from({ id: 'workspace-a', slug: 'workspace-a', primary_host: 'workspace-a.test', host_aliases: '[]', state: 'active', kind: 'workspace', appearance: 'workspace-a' });
const map = TenantRouteMap.build([site, workspace], { admin: 'admin.platform.test', api: 'api.platform.test', frontend: 'frontend.platform.test' });

describe('GatewayRouteRules.resolveTarget', () => {
  it('routes by host from the tenant table: site → frontend, workspace → admin, api. alias → api', () => {
    expect(GatewayRouteRules.resolveTarget(map, 'acme.test', '/', targets)).toBe(targets.frontend);
    expect(GatewayRouteRules.resolveTarget(map, 'workspace-a.test', '/alpha/affiliates', targets)).toBe(targets.admin);
    expect(GatewayRouteRules.resolveTarget(map, 'api.acme.test', '/api/plugins/chi/gw', targets)).toBe(targets.api);
    expect(GatewayRouteRules.resolveTarget(map, 'admin.platform.test', '/', targets)).toBe(targets.admin);
  });

  it('a workspace console reaches the api on its own origin: /api and asset paths on an admin host go to the api', () => {
    expect(GatewayRouteRules.resolveTarget(map, 'workspace-a.test', '/api/auth/host', targets)).toBe(targets.api);
    expect(GatewayRouteRules.resolveTarget(map, 'workspace-a.test', '/plugins/alpha/ui/bundle.js', targets)).toBe(targets.api);
    // A SITE's storefront reaches the api on its own host too, so the site's name survives the call.
    expect(GatewayRouteRules.resolveTarget(map, 'acme.test', '/api/system/frontend', targets)).toBe(targets.api);
    expect(GatewayRouteRules.resolveTarget(map, 'acme.test', '/shop/cosmic-box', targets)).toBe(targets.frontend);
    expect(GatewayRouteRules.resolveTarget(map, 'workspace-a.test', '/uploads/2026/09/logo.png', targets)).toBe(targets.api);
  });

  it('the admin keeps its own pages on an admin host: /media and /plugins/<slug>/settings are not api paths', () => {
    for (const host of ['admin.platform.test', 'workspace-a.test']) {
      expect(GatewayRouteRules.resolveTarget(map, host, '/media', targets)).toBe(targets.admin);
      expect(GatewayRouteRules.resolveTarget(map, host, '/plugins/chi/settings', targets)).toBe(targets.admin);
      expect(GatewayRouteRules.resolveTarget(map, host, '/plugins/installed', targets)).toBe(targets.admin);
      expect(GatewayRouteRules.resolveTarget(map, host, '/themes', targets)).toBe(targets.admin);
      expect(GatewayRouteRules.resolveTarget(map, host, '/plugins/zeta/ui/bundle.js', targets)).toBe(targets.api);
      expect(GatewayRouteRules.resolveTarget(map, host, '/api/system/admin/metadata', targets)).toBe(targets.api);
    }
  });

  it('answers a host nobody owns with nothing — fail-closed, like the api', () => {
    expect(GatewayRouteRules.resolveTarget(map, 'stranger.test', '/', targets)).toBeNull();
  });

  it('without a routing map it is the single-domain gateway it always was: path rules', () => {
    expect(GatewayRouteRules.resolveTarget(null, 'platform.test', '/api/health', targets)).toBe(targets.api);
    expect(GatewayRouteRules.resolveTarget(null, 'platform.test', '/admin/sites', targets)).toBe(targets.admin);
    expect(GatewayRouteRules.resolveTarget(null, 'platform.test', '/shop', targets)).toBe(targets.frontend);
  });
});

describe('PlatformGateway under a burst', () => {
  it('serves every request of one page load and stays up', async () => {
    const http = await import('http');
    const upstream = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end('{"ok":true}');
    });
    await new Promise<void>((resolve) => upstream.listen(0, resolve));
    const upstreamPort = (upstream.address() as any).port;

    process.env.PORT = '0';
    process.env.API_TARGET_URL = `http://127.0.0.1:${upstreamPort}`;
    process.env.FRONTEND_TARGET_URL = `http://127.0.0.1:${upstreamPort}`;
    const gateway = new PlatformGateway({ watch: () => undefined, unwatch: () => undefined, refresh: async () => null, resolveMap: async () => null, map: () => null, enabled: false, ageMs: 0 } as any);
    gateway.start();
    await gateway.listener!.listening;
    const port = gateway.listener!.port;

    // One storefront page load is a burst, not a trickle. A gateway that opened and closed a socket per
    // call answered `Parse Error: Data after 'Connection: close'` and then DIED on the first response it
    // could no longer write to — every site 502 until the container came back.
    const statuses = await Promise.all(Array.from({ length: 25 }, () =>
      fetch(`http://127.0.0.1:${port}/api/system/frontend`).then((r) => r.status).catch((e) => String(e))));
    expect(statuses.every((status) => status === 200)).toBe(true);

    await gateway.stop(0);
    upstream.close();
  });
});

/**
 * A deployment nobody has claimed has no tenants and no console address, so there is no host to
 * recognise — and the fail-closed 404 would leave a fresh install with NO address that answers.
 * While `SetupMode` says so, any host falls through to the same path rules a deployment without a
 * routing map already uses. It is the existing rule applied for a while, not a new one.
 */
describe('PlatformGateway setup mode', () => {
  const targets = { api: 'http://api:3000', admin: 'http://admin:3000', frontend: 'http://frontend:3000' };

  it('serves the console by PATH for a host it has never heard of, while setup is open', () => {
    const map = TenantRouteMap.fromJson({ routes: [], setup: true });

    // The CONSOLE, not the frontend: during setup there are no sites, so the generic path rule would
    // land the operator on nothing at all.
    expect(GatewayRouteRules.resolveTarget(map, '203.0.113.5', '/', targets)).toBe(targets.admin);
    expect(GatewayRouteRules.resolveTarget(map, '203.0.113.5', '/setup', targets)).toBe(targets.admin);
    expect(GatewayRouteRules.resolveTarget(map, 'anything.example', '/api/auth/setup', targets)).toBe(targets.api);
  });

  it('REFUSES that same unknown host the moment setup is no longer open', () => {
    const map = TenantRouteMap.fromJson({ routes: [], setup: false });

    expect(GatewayRouteRules.resolveTarget(map, '203.0.113.5', '/', targets)).toBeNull();
    expect(GatewayRouteRules.resolveTarget(map, 'anything.example', '/api/auth/setup', targets)).toBeNull();
  });

  it('carries the flag across the JSON the gateway actually fetches', () => {
    expect(TenantRouteMap.fromJson({ routes: [], setup: true }).setup).toBe(true);
    expect(TenantRouteMap.fromJson({ routes: [] }).setup).toBe(false);
    expect(new TenantRouteMap([], true).toJSON().setup).toBe(true);
  });
});

describe('GatewayApiHostPath.upstream', () => {
  it('serves the api at the root of a host that IS the api — the api still sees its base path', () => {
    expect(GatewayApiHostPath.upstream(map, 'api.platform.test', '/plugins/chi/platform/webhooks/meta?hub.mode=subscribe')).toBe(`${ApiVersionUtils.API_BASE_PATH}/plugins/chi/platform/webhooks/meta?hub.mode=subscribe`);
    expect(GatewayApiHostPath.upstream(map, 'api.platform.test', '/health')).toBe(`${ApiVersionUtils.API_BASE_PATH}/health`);
  });

  it('leaves a path that already names the api alone, so every existing /api client keeps working', () => {
    expect(GatewayApiHostPath.upstream(map, 'api.platform.test', `${ApiVersionUtils.API_BASE_PATH}/plugins/chi/gw`)).toBe(`${ApiVersionUtils.API_BASE_PATH}/plugins/chi/gw`);
    expect(GatewayApiHostPath.upstream(map, 'api.platform.test', '/uploads/2026/09/logo.png')).toBe('/uploads/2026/09/logo.png');
    expect(GatewayApiHostPath.upstream(map, 'api.platform.test', '/plugins/chi/ui/bundle.js')).toBe('/plugins/chi/ui/bundle.js');
  });

  it('never touches a console, a storefront, an unknown host or a deployment without a map', () => {
    expect(GatewayApiHostPath.upstream(map, 'admin.platform.test', '/plugins/chi/settings')).toBe('/plugins/chi/settings');
    expect(GatewayApiHostPath.upstream(map, 'acme.test', '/shop')).toBe('/shop');
    expect(GatewayApiHostPath.upstream(map, 'stranger.test', '/plugins/x')).toBe('/plugins/x');
    expect(GatewayApiHostPath.upstream(null, 'api.platform.test', '/plugins/x')).toBe('/plugins/x');
  });
});
