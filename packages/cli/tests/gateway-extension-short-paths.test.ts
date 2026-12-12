import { describe, expect, it } from 'vitest';
import { ApiPathUtils, ExtensionShortPaths, GatewayTarget, PluginOwners, PluginState, TenantRecord, TenantRouteMap } from '@fromcode119/core';
import { GatewayApiHostPath } from '@cli/services/gateway/gateway-api-host-path';
import { GatewayRouteRules } from '@cli/services/gateway/gateway-route-rules';

/**
 * A short root address an extension claims (`/r/<code>`) reaches that extension's own api route on
 * every routed host — a storefront, a workspace console, an api host — with the host unchanged.
 */
const site = TenantRecord.from({ id: 'shop', slug: 'shop', primary_host: 'shop.example.com', state: 'active', kind: 'site' });
const workspace = TenantRecord.from({ id: 'ws', slug: 'ws', primary_host: 'ws.example.com', state: 'active', kind: 'workspace' });
const targets = { [GatewayTarget.API.value]: 'http://api', [GatewayTarget.ADMIN.value]: 'http://admin', [GatewayTarget.FRONTEND.value]: 'http://frontend' };
const ACTIVE = PluginState.ACTIVE;
PluginOwners.record('site-own', 'shop');
const claims = ExtensionShortPaths.fromPlugins([
  { manifest: { slug: 'waiting', shortPaths: ['r'] }, state: ACTIVE, registrationDeferred: { isFreshInstall: true } },
  { manifest: { slug: 'off', shortPaths: ['r'] }, state: PluginState.INACTIVE },
  { manifest: { slug: 'violated', shortPaths: ['r'] }, state: ACTIVE, securityViolation: 'db' },
  { manifest: { slug: 'site-own', shortPaths: ['r'] }, state: ACTIVE },
  { manifest: { slug: 'links', shortPaths: ['r'] }, state: ACTIVE },
  { manifest: { slug: 'late', shortPaths: ['r', 'go-long', 'R', 'q'] }, state: ACTIVE },
  { manifest: { slug: 'broken', shortPaths: ['b'] }, state: ACTIVE, loadFailed: true },
]);
const map = TenantRouteMap.build([site, workspace], { api: 'https://api.example.com' }).withShortPaths(claims);

describe('extension short paths', () => {
  it('keeps the first claim, one or two lowercase letters, from approved platform plugins that run', () => {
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

describe('the own host of a workspace sold through a customers\' console', () => {
  const soldMap = TenantRouteMap.build([site, workspace], { api: 'https://api.example.com' }, false, new Map([['ws', 'app.shop.example.com']])).withShortPaths(claims);

  it('still answers the short links it already sent, on the api', () => {
    expect(GatewayApiHostPath.upstream(soldMap, 'ws.example.com', '/r/abc123')).toBe(ApiPathUtils.pluginPath('links', '/r/abc123'));
    expect(routed(soldMap, 'ws.example.com', '/r/abc123')).toBe('http://api');
  });

  const routed = (map: TenantRouteMap, host: string, path: string) =>
    GatewayRouteRules.resolveTarget(map, host, GatewayApiHostPath.upstream(map, host, path), targets);

  it('answers nothing else: not the console, not the api, not another extension', () => {
    for (const path of ['/', '/rules', '/login', '/api/auth/session', '/api/plugins/other/r/abc', '/api/plugins/links/settings']) {
      expect(routed(soldMap, 'ws.example.com', path)).toBeNull();
    }
  });

  it('keeps that rule through the trip to the gateway as JSON, and leaves every other host alone', () => {
    const copy = TenantRouteMap.fromJson(JSON.parse(JSON.stringify(soldMap.toJSON())));
    expect(routed(copy, 'ws.example.com', '/rules')).toBeNull();
    expect(routed(copy, 'ws.example.com', '/r/abc')).toBe('http://api');
    expect(routed(copy, 'shop.example.com', '/rules')).toBe('http://frontend');
  });
});
