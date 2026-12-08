import { describe, expect, it } from 'vitest';
import { TenantRecord, TenantRouteMap } from '@fromcode119/core';
import { GatewayApiHostPath } from '@cli/services/gateway/gateway-api-host-path';

/**
 * An api host the operator bound to one extension answers that extension at its root, with the Host
 * unchanged. The paths that already name the api keep passing unchanged, and a host nobody bound is
 * the plain api at its root.
 */
const site = (over: Record<string, unknown> = {}) => TenantRecord.from({
  id: 'acme', slug: 'acme', primary_host: 'acme.test', state: 'active', kind: 'site',
  host_aliases: '["api.acme.test","plain.acme.test","www.acme.test"]',
  host_roles: '{"api.acme.test":"api","plain.acme.test":"api"}',
  host_plugins: '{"api.acme.test":"x"}',
  ...over,
});
const mapOf = (record: TenantRecord) => TenantRouteMap.build([record], { frontend: 'acme.test' });
const upstream = (map: TenantRouteMap, host: string, url: string) => GatewayApiHostPath.upstream(map, host, url);

describe('an api host bound to one extension', () => {
  const map = mapOf(site());

  it('answers the extension at its root, keeping the query string', () => {
    expect(upstream(map, 'api.acme.test', '/tasks/1')).toBe('/api/plugins/x/tasks/1');
    expect(upstream(map, 'api.acme.test', '/tasks?x=1')).toBe('/api/plugins/x/tasks?x=1');
    expect(upstream(map, 'api.acme.test', '/')).toBe('/api/plugins/x');
  });

  it('lets a path that already names the api pass unchanged', () => {
    expect(upstream(map, 'api.acme.test', '/api/v1/collections/pages')).toBe('/api/v1/collections/pages');
    expect(upstream(map, 'api.acme.test', '/api/plugins/y/hook?a=b')).toBe('/api/plugins/y/hook?a=b');
  });

  it('keeps every extension reachable by slug, as on an unbound api host', () => {
    expect(upstream(map, 'api.acme.test', '/plugins/y/webhooks/paddle')).toBe('/api/plugins/y/webhooks/paddle');
    expect(upstream(map, 'api.acme.test', '/plugins/x/tasks?x=1')).toBe('/api/plugins/x/tasks?x=1');
    expect(upstream(map, 'api.acme.test', '/plugins/y')).toBe('/api/plugins/y');
    expect(upstream(map, 'api.acme.test', '/pluginsfoo/1')).toBe('/api/plugins/x/pluginsfoo/1');
  });

  it('leaves an unbound api host serving the api at its root', () => {
    expect(upstream(map, 'plain.acme.test', '/plugins/x/tasks?x=1')).toBe('/api/plugins/x/tasks?x=1');
  });

  it('leaves a host that is not the api alone', () => {
    expect(upstream(map, 'www.acme.test', '/tasks/1')).toBe('/tasks/1');
  });

  it('still hands a short path an extension claims to that extension', () => {
    const claimed = map.withShortPaths({ r: 'z' });
    expect(upstream(claimed, 'api.acme.test', '/r/abc')).toBe('/api/plugins/z/r/abc');
  });

  it('survives the trip through the route JSON the gateway fetches', () => {
    const fetched = TenantRouteMap.fromJson(JSON.parse(JSON.stringify(map.toJSON())));
    expect(upstream(fetched, 'api.acme.test', '/tasks?x=1')).toBe('/api/plugins/x/tasks?x=1');
  });
});
