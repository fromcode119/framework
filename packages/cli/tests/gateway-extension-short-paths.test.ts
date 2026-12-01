import { describe, expect, it } from 'vitest';
import { ApiPathUtils, ExtensionShortPaths, GatewayTarget, TenantRecord, TenantRouteMap } from '@fromcode119/core';
import { GatewayApiHostPath } from '@cli/services/gateway/gateway-api-host-path';
import { GatewayRouteRules } from '@cli/services/gateway/gateway-route-rules';

/**
 * A short root address an extension claims (`/r/<code>`) reaches that extension's own api route on
 * every routed host — a storefront, a workspace console, an api host — with the host unchanged.
 */
const site = TenantRecord.from({ id: 'shop', slug: 'shop', primary_host: 'shop.example.com', state: 'active', kind: 'site' });
const workspace = TenantRecord.from({ id: 'ws', slug: 'ws', primary_host: 'ws.example.com', state: 'active', kind: 'workspace' });
const targets = { [GatewayTarget.API.value]: 'http://api', [GatewayTarget.ADMIN.value]: 'http://admin', [GatewayTarget.FRONTEND.value]: 'http://frontend' };
const claims = ExtensionShortPaths.fromPlugins([
  { manifest: { slug: 'links', shortPaths: ['r'] } },
  { manifest: { slug: 'late', shortPaths: ['r', 'go-long', 'R', 'q'] } },
  { manifest: { slug: 'broken', shortPaths: ['b'] }, loadFailed: true },
]);
const map = TenantRouteMap.build([site, workspace], { api: 'https://api.example.com' }).withShortPaths(claims);

describe('extension short paths', () => {
  it('keeps the first claim, one or two lowercase letters, from plugins that loaded', () => {
    expect(claims).toEqual({ r: 'links', q: 'late' });
  });

  it('survives the trip to the gateway as JSON', () => {
    expect(TenantRouteMap.fromJson(JSON.parse(JSON.stringify(map.toJSON()))).shortPaths).toEqual(claims);
  });

  it.each(['shop.example.com', 'ws.example.com', 'api.example.com'])('%s: /r/<code> reaches the claiming plugin on the api', (host) => {
    const url = GatewayApiHostPath.upstream(map, host, '/r/abc123?x=1');
    expect(url).toBe(`${ApiPathUtils.pluginPath('links', '/r/abc123')}?x=1`);
    expect(GatewayRouteRules.resolveTarget(map, host, url, targets)).toBe('http://api');
  });

  it('leaves unclaimed and longer roots to the app', () => {
    expect(GatewayApiHostPath.upstream(map, 'shop.example.com', '/rx/abc')).toBe('/rx/abc');
    expect(GatewayApiHostPath.upstream(map, 'shop.example.com', '/b/abc')).toBe('/b/abc');
    expect(GatewayRouteRules.resolveTarget(map, 'ws.example.com', '/rules', targets)).toBe('http://admin');
  });

  it('an unknown host gets nothing rewritten, and no route', () => {
    expect(GatewayApiHostPath.upstream(map, 'elsewhere.test', '/r/abc')).toBe('/r/abc');
    expect(GatewayRouteRules.resolveTarget(map, 'elsewhere.test', '/r/abc', targets)).toBeNull();
  });
});
