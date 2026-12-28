import { afterEach, describe, expect, it, vi } from 'vitest';
import { PluginTenantAccess } from '@core/plugin/tenant/plugin-tenant-access';
import { TenantThemeAccess } from '@core/theme/tenant-theme-access';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { TenantIdentity } from '@core/tenant/provisioning/tenant-identity';
import { TenantRegistryService } from '@core/tenant/provisioning/tenant-registry-service';

function fakeDb(tenants: Array<Record<string, unknown>>) {
  return {
    rows: tenants,
    find: vi.fn(async () => tenants.map((t) => ({ ...t }))),
    findOne: vi.fn(async (_table: string, where: any) => tenants.find((t) => t.id === where.id) ?? null),
    insert: vi.fn(async (_table: string, row: any) => { tenants.push({ ...row, host_aliases: row.host_aliases }); return row; }),
    update: vi.fn(async (_table: string, where: any, patch: any) => { Object.assign(tenants.find((t) => t.id === where.id) as any, patch); return {}; }),
    delete: vi.fn(async () => true),
  } as any;
}

const EXISTING = { id: 't1', slug: 'acme', primary_host: 'acme.test', host_aliases: ['www.acme.test'], state: 'active' };

afterEach(() => {
  PluginTenantAccess.reset();
  TenantThemeAccess.reset();
});

describe('TenantRegistryService', () => {
  it('refuses a host another tenant already routes — including one of its ALIASES', async () => {
    const service = new TenantRegistryService(fakeDb([{ ...EXISTING }]), new TenantResolverService(fakeDb([])));
    await expect(service.create(TenantIdentity.from({ kind: 'site', slug: 'globex', primaryHost: 'www.acme.test' }))).rejects.toThrow(/already routes to tenant "acme"/);
    await expect(service.create(TenantIdentity.from({ kind: 'site', slug: 'acme', primaryHost: 'other.test' }))).rejects.toThrow(/slug "acme"/);
  });

  it('invalidates the LIVE resolver on every write, so routing follows without a restart', async () => {
    const db = fakeDb([{ ...EXISTING }]);
    const resolver = new TenantResolverService(db);
    expect((await resolver.resolveByHost('acme.test'))?.id).toBe('t1');
    const spy = vi.spyOn(resolver, 'invalidate');

    const service = new TenantRegistryService(db, resolver);
    await service.create(TenantIdentity.from({ kind: 'site', slug: 'globex', primaryHost: 'globex.test' }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await resolver.resolveByHost('globex.test'))?.slug).toBe('globex');

    await service.update('t1', { state: 'suspended' });
    expect(spy).toHaveBeenCalledTimes(2);
    expect((await resolver.resolveByHost('acme.test'))?.isActive).toBe(false);
  });

  it('lets an update keep its own hosts while still refusing another tenant\'s', async () => {
    const db = fakeDb([{ ...EXISTING }, { id: 't2', slug: 'globex', primary_host: 'globex.test', host_aliases: [], state: 'active' }]);
    const service = new TenantRegistryService(db, new TenantResolverService(db));
    await expect(service.update('t1', { hostAliases: ['www.acme.test', 'shop.acme.test'] })).resolves.toBeTruthy();
    await expect(service.update('t1', { hostAliases: ['globex.test'] })).rejects.toThrow(/already routes to tenant "globex"/);
  });

  it('shows a site under a path only of a site in the same circle, and never over a console', async () => {
    const parent = { ...EXISTING, kind: 'site', circle_id: 'c1', console_path: '/admin' };
    const child = { id: 't2', slug: 'german', primary_host: 'de.acme.test', host_aliases: [], state: 'active', kind: 'site', circle_id: null as string | null };
    const db = fakeDb([parent, child]);
    const service = new TenantRegistryService(db, new TenantResolverService(db));
    await expect(service.update('t2', { publicAddress: 'acme.test/de' })).rejects.toThrow(/one circle/);
    child.circle_id = 'c1';
    await expect(service.update('t2', { publicAddress: 'acme.test/admin' })).rejects.toThrow(/console opens/);
    await expect(service.update('t2', { publicAddress: 'nobody.test/de' })).rejects.toThrow(/needs another site/);
    expect(String((await service.update('t2', { publicAddress: 'https://ACME.test/de/' })).publicAddress)).toBe('acme.test/de');
    await expect(service.update('t1', { consolePath: '/de' })).rejects.toThrow(/is shown/);
    // Neither the domain's own site nor a stranger may take the host from under it.
    await expect(service.update('t1', { primaryHost: 'moved.test' })).rejects.toThrow(/is shown at/);
    await expect(service.remove('t1')).rejects.toThrow(/is shown at/);
    expect((await service.update('t2', { publicAddress: '' })).publicAddress).toBeNull();
  });

  it('lets a site shown under a path go without a host of its own, and keeps it reachable', async () => {
    const parent = { ...EXISTING, kind: 'site', circle_id: 'c1' };
    const child = { id: 't2', slug: 'german', primary_host: 'de.acme.test', host_aliases: ['old.acme.test'], state: 'active', kind: 'site', circle_id: 'c1', public_address: '' };
    const db = fakeDb([parent, child]);
    db.withTenant = async (_id: string, run: () => unknown) => run();
    db.withPlatformAdmin = async (run: () => unknown) => run();
    const resolver = new TenantResolverService(db);
    const service = new TenantRegistryService(db, resolver);
    await expect(service.update('t2', { primaryHost: '', hostAliases: [] })).rejects.toThrow(/primary host is required/);
    await service.update('t2', { publicAddress: 'acme.test/de' });
    await expect(service.update('t2', { primaryHost: '' })).rejects.toThrow(/Name a primary host/);

    const site = await service.update('t2', { primaryHost: '', hostAliases: [] });
    expect(child.primary_host).toBeNull();
    expect(site.address).toBe('acme.test/de');
    expect(site.hosts()).toEqual(['german.site.internal']);
    expect((await resolver.resolveByHost('german.site.internal'))?.id).toBe('t2');
    expect((await resolver.resolveByAddress('ACME.test/de'))?.id).toBe('t2');
    expect(await resolver.resolveByHost('de.acme.test')).toBeNull();
    await expect(service.update('t2', { consolePath: '/admin' })).rejects.toThrow(/takes no console path/);
    // Without the path there would be nothing left to open it at.
    await expect(service.update('t2', { publicAddress: '' })).rejects.toThrow(/primary host is required/);
    // The freed name may be given to anyone; the inner one to nobody.
    await expect(service.update('t1', { hostAliases: ['www.acme.test', 'de.acme.test'] })).resolves.toBeTruthy();
    await expect(service.update('t1', { hostAliases: ['german.site.internal'] })).rejects.toThrow(/uses inside/);
  });

  it('remove() clears the tenant\'s configuration rows and the registry row', async () => {
    const db = fakeDb([{ ...EXISTING }]);
    await new TenantRegistryService(db, new TenantResolverService(db)).remove('t1');
    const tables = db.delete.mock.calls.map((call: any[]) => call[0]);
    expect(tables).toEqual(['_system_tenant_plugins', '_system_tenant_themes', '_system_tenant_memberships', '_system_circle_admin_grants', '_system_tenants']);
  });
});
