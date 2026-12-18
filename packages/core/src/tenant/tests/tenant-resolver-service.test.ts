import { TenantResolverService } from '@core/tenant/tenant-resolver-service';

/**
 * A workspace sold through its seller's console has no address of its own. The resolver kept tenants
 * by host only, so such a workspace could not be found by id either: the session bound to it led
 * nowhere, and its scheduled work never ran.
 */

const row = (id: string, primaryHost: string | null, kind = 'workspace', state = 'active') => ({
  id, slug: id, primary_host: primaryHost, host_aliases: '[]', host_roles: '{}', kind, state, visibility: 'private', environment: 'production', appearance: kind === 'workspace' ? 'shop' : '',
});

const resolverOf = (rows: Array<Record<string, unknown>>) => new TenantResolverService({ find: vi.fn(async () => rows) });

describe('finding a tenant', () => {
  it('finds a workspace with no address of its own by id', async () => {
    const resolver = resolverOf([row('shop', 'shop.example.com', 'site'), row('studio', null)]);

    expect((await resolver.resolveById('studio'))?.id).toBe('studio');
  });

  it('still answers by host for the tenants that have one, and never for one that has none', async () => {
    const resolver = resolverOf([row('shop', 'shop.example.com', 'site'), row('studio', null)]);

    expect((await resolver.resolveByHost('shop.example.com'))?.id).toBe('shop');
    expect(await resolver.resolveByHost('')).toBeNull();
  });

  it('runs work for every active tenant, address or not, once each', async () => {
    const resolver = resolverOf([row('shop', 'shop.example.com', 'site'), row('studio', null), row('paused', null, 'workspace', 'suspended')]);

    expect((await resolver.listActive()).map((tenant) => tenant.id).sort()).toEqual(['shop', 'studio']);
  });
});
