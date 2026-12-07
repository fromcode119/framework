import { describe, expect, it } from 'vitest';
import { GatewayTarget } from '@core/tenant/gateway-target';
import { TenantIdentity } from '@core/tenant/provisioning/tenant-identity';
import { TenantRecord } from '@core/tenant/tenant-record';
import { TenantRoute } from '@core/tenant/tenant-route';
import { TenantRouteMap } from '@core/tenant/tenant-route-map';

/**
 * An api host may answer ONE extension at its root. The binding is only ever stored for a host the
 * tenant has whose declared role is the api, so a row never carries a choice nothing honours.
 */
const identity = (over: Record<string, unknown> = {}) => TenantIdentity.from({
  slug: 'shop', primaryHost: 'shop.example.com', hostAliases: ['api.shop.example.com', 'www.shop.example.com'], kind: 'site',
  hostRoles: { 'api.shop.example.com': 'api' }, ...over,
});

describe('TenantIdentity host plugins', () => {
  it('keeps a binding on a host that is an api host of the tenant', () => {
    expect(identity({ hostPlugins: { 'API.shop.example.com': 'tasks' } }).hostPlugins).toEqual({ 'api.shop.example.com': 'tasks' });
  });

  it('drops a binding on a host whose role is not the api', () => {
    expect(identity({ hostPlugins: { 'www.shop.example.com': 'tasks' } }).hostPlugins).toEqual({});
  });

  it('drops a binding for a host the tenant no longer has', () => {
    expect(identity({ hostPlugins: { 'gone.shop.example.com': 'tasks' } }).hostPlugins).toEqual({});
  });

  it('drops a value that is not a plugin slug', () => {
    for (const bad of ['', 'Tasks', 'a/b', '../x', {}, null, '-x']) {
      expect(identity({ hostPlugins: { 'api.shop.example.com': bad } }).hostPlugins, String(bad)).toEqual({});
    }
  });

  it('reads the JSON text a form or a row may carry, and ignores anything else', () => {
    expect(identity({ hostPlugins: '{"api.shop.example.com":"tasks"}' }).hostPlugins).toEqual({ 'api.shop.example.com': 'tasks' });
    expect(identity({ hostPlugins: 'not json' }).hostPlugins).toEqual({});
    expect(identity({ hostPlugins: ['tasks'] }).hostPlugins).toEqual({});
  });

  it('drops the binding when the host stops being the api', () => {
    expect(identity({ hostRoles: {}, hostPlugins: { 'api.shop.example.com': 'tasks' } }).hostPlugins).toEqual({});
  });
});

describe('TenantRecord and the route map', () => {
  const row = (over: Record<string, unknown> = {}) => ({
    id: 'shop', slug: 'shop', primary_host: 'shop.example.com', state: 'active', kind: 'site',
    host_aliases: '["api.shop.example.com","www.shop.example.com"]',
    host_roles: '{"api.shop.example.com":"api"}',
    host_plugins: '{"api.shop.example.com":"tasks","www.shop.example.com":"tasks"}',
    ...over,
  });
  const platform = { frontend: 'shop.example.com' };

  it('hands the bound slug to the route of an api host only', () => {
    const map = TenantRouteMap.build([TenantRecord.from(row())], platform);
    expect(map.resolve('api.shop.example.com')?.rootPlugin).toBe('tasks');
    expect(map.resolve('www.shop.example.com')?.rootPlugin).toBe('');
  });

  it('binds nothing when the column is NULL or empty', () => {
    for (const value of [null, '', '{}']) {
      const map = TenantRouteMap.build([TenantRecord.from(row({ host_plugins: value }))], platform);
      expect(map.resolve('api.shop.example.com')?.rootPlugin, String(value)).toBe('');
    }
  });

  it('ignores a binding whose host is no longer declared as the api', () => {
    const map = TenantRouteMap.build([TenantRecord.from(row({ host_roles: '{}' }))], platform);
    expect(map.resolve('api.shop.example.com')?.rootPlugin).toBe('');
  });

  it('keeps the slug through the route JSON, and only on an api route', () => {
    const route = new TenantRoute('api.shop.example.com', GatewayTarget.API, 'shop', '', '', 'tasks');
    expect(TenantRoute.from(route.toJSON())?.rootPlugin).toBe('tasks');
    expect(TenantRoute.from({ ...route.toJSON(), target: 'frontend' })?.rootPlugin).toBe('');
    expect(TenantRoute.from({ ...route.toJSON(), rootPlugin: '../x' })?.rootPlugin).toBe('');
  });
});
