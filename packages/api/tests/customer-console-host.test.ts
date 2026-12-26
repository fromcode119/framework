import { describe, expect, it } from 'vitest';
import { GatewayTarget, HostPermission, HostPermissionVerdict, TenantHostRole, TenantRecord, TenantRouteMap, WorkspaceConsoleAddresses, WorkspaceSale } from '@fromcode119/core';
import { vi } from 'vitest';
import { AdminTenantResolver } from '@api/services/request/admin-tenant-resolver';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';

/**
 * A site that sells workspaces can give all its customers ONE console address (`app.product.com`), the
 * way a SaaS keeps every customer on one domain. That host is not the site's own console and does not
 * name a tenant: the session picks among the workspaces this site sold the person, and nothing else —
 * not the site itself, not another site the same account happens to administer — opens there.
 */
const site = (over: Record<string, unknown> = {}) => TenantRecord.from({
  id: 'product', slug: 'product', primary_host: 'product.example', state: 'active', visibility: 'public', kind: 'site',
  host_aliases: JSON.stringify(['app.product.example']),
  host_roles: JSON.stringify({ 'app.product.example': 'customer-console' }),
  console_path: '/admin',
  ...over,
});

const hostService = (record: TenantRecord) => new WorkspaceHostService({
  resolveByHost: async (host: string) => (record.hosts().includes(host) ? record : null),
} as never);

const request = (host: string, cookie = '') => ({ headers: { host, cookie, 'x-framework-client': 'admin-ui' }, cookies: {}, get: () => undefined }) as any;

const resolver = (record: TenantRecord, claim: Record<string, unknown>, sold: string[], soldKind = 'workspace') => new AdminTenantResolver(
  { verifyToken: async () => claim } as never,
  { resolveById: async (id: string) => TenantRecord.from({ id, slug: id, primary_host: `${id}.example`, state: 'active', kind: soldKind }) } as never,
  { hasAccess: async () => true } as never,
  hostService(record),
  async (siteIds) => (siteIds.includes(record.id) ? sold : []),
);

describe('A site\'s customers\' console', () => {
  it('is served by the console app, as a declared role on an alias', () => {
    const product = site();
    expect(product.roleFor('app.product.example')).toBe(TenantHostRole.CUSTOMER_CONSOLE);
    expect(product.customerConsoleHosts()).toEqual(['app.product.example']);
    const route = TenantRouteMap.build([product], { admin: 'https://console.example', api: 'https://api.example', frontend: '' }).resolve('app.product.example');
    expect(route?.target).toBe(GatewayTarget.ADMIN);
  });

  it('is never the primary host, and never a workspace\'s', () => {
    const onPrimary = site({ host_roles: JSON.stringify({ 'product.example': 'customer-console' }) });
    expect(onPrimary.roleFor('product.example')).toBe(TenantHostRole.STOREFRONT);
    const workspace = site({ kind: 'workspace' });
    expect(workspace.roleFor('app.product.example')).toBe(TenantHostRole.ADMIN);
  });

  it('does not pin the site, though the site has a console path', async () => {
    const product = site();
    expect(await hostService(product).resolve(request('app.product.example'))).toBeNull();
    expect((await hostService(product).customerConsoleSite(request('app.product.example')))?.id).toBe('product');
    // The site's own storefront host is not its customers' console.
    expect(await hostService(product).customerConsoleSite(request('product.example'))).toBeNull();
  });

  it('is found by the host on the entry from the selling site, which carries the site as its Referer', async () => {
    // The entry navigation never passes the console's resolver, so the controller looks the host up itself.
    const entry = { headers: { host: 'app.product.example', referer: 'https://product.example/account' }, cookies: {}, get: (name: string) => (name.toLowerCase() === 'referer' ? 'https://product.example/account' : undefined) } as any;
    expect((await hostService(site()).customerConsoleSite(entry))?.id).toBe('product');
  });

  it('opens the workspace the session chose when this site sold it', async () => {
    const req = request('app.product.example', 'fc_token=t');
    const result = await resolver(site(), { id: '7', tenantId: 'ws-ana' }, ['ws-ana']).resolve(req);
    expect(result.tenant?.id).toBe('ws-ana');
    expect(WorkspaceHostService.customerConsoleOf(req)?.id).toBe('product');
  });

  it('refuses a workspace this site did not sell, even one the account administers', async () => {
    const result = await resolver(site(), { id: '7', tenantId: 'other-site' }, ['ws-ana']).resolve(request('app.product.example', 'fc_token=t'));
    expect(result.tenant).toBeNull();
    expect(result.reason?.value).toBe('no_tenant_selected');
  });

  it('turns away an account this site sold nothing to', async () => {
    const result = await resolver(site(), { id: '7', tenantId: 'product' }, []).resolve(request('app.product.example', 'fc_token=t'));
    expect(result.tenant).toBeNull();
    expect(result.reason?.isAccessRevoked).toBe(true);
  });

  it('leaves a workspace it sold no address of its own: that host answers only the short links it already sent', async () => {
    const product = site();
    const sold = TenantRecord.from({ id: 'ws-ana', slug: 'ana', primary_host: 'ana.product.example', state: 'active', kind: 'workspace' });
    const byHand = TenantRecord.from({ id: 'ws-own', slug: 'own', primary_host: 'own.product.example', state: 'active', kind: 'workspace' });
    const read = vi.spyOn(WorkspaceSale, 'read').mockImplementation(async (_db, id) => (id === 'ws-ana' ? new WorkspaceSale('product', '7') : null));
    const consoles = await WorkspaceConsoleAddresses.of({}, [product, sold, byHand]);
    read.mockRestore();
    expect([...consoles]).toEqual([['ws-ana', 'app.product.example']]);
    const map = TenantRouteMap.build([product, sold, byHand], { admin: 'https://console.example' }, false, consoles);
    expect(map.resolve('ana.product.example')?.shortPathsOnly).toBe(true);
    expect(map.resolve('ana.product.example')?.target).toBe(GatewayTarget.API);
    expect(HostPermission.decide('ana.product.example', [product, sold, byHand], {}, consoles)).toBe(HostPermissionVerdict.PERMITTED);
    expect(map.resolve('own.product.example')?.shortPathsOnly).toBe(false);
    expect(HostPermission.decide('own.product.example', [product, sold, byHand], {}, consoles)).toBe(HostPermissionVerdict.PERMITTED);
    expect(map.resolve('own.product.example')?.redirectHost).toBe('');
    expect(map.resolve('own.product.example')?.target).toBe(GatewayTarget.ADMIN);
  });

  it('opens a SITE this site sold the same way, and the sold site keeps serving its storefront on its own host', async () => {
    const product = site();
    const req = request('app.product.example', 'fc_token=t');
    const result = await resolver(product, { id: '7', tenantId: 'site-ana' }, ['site-ana'], 'site').resolve(req);
    expect(result.tenant?.id).toBe('site-ana');
    expect(result.tenant?.kind.isSite).toBe(true);
    expect(WorkspaceHostService.customerConsoleOf(req)?.id).toBe('product');

    const soldSite = TenantRecord.from({ id: 'site-ana', slug: 'ana', primary_host: 'ana.product.example', state: 'active', kind: 'site' });
    const read = vi.spyOn(WorkspaceSale, 'read').mockImplementation(async (_db, id) => (id === 'site-ana' ? new WorkspaceSale('product', '7') : null));
    const consoles = await WorkspaceConsoleAddresses.of({}, [product, soldSite]);
    read.mockRestore();
    // No console address for it: that is what turns a workspace's host into a short-links-only one.
    expect(consoles.size).toBe(0);
    const map = TenantRouteMap.build([product, soldSite], { admin: 'https://console.example' }, false, consoles);
    expect(map.resolve('ana.product.example')?.target).toBe(GatewayTarget.FRONTEND);
    expect(map.resolve('ana.product.example')?.shortPathsOnly).toBe(false);
    expect(HostPermission.decide('ana.product.example', [product, soldSite], {}, consoles)).toBe(HostPermissionVerdict.PERMITTED);
  });

  it('reads no sale at all when no site has a customers\' console', async () => {
    const read = vi.spyOn(WorkspaceSale, 'read');
    const plain = site({ host_roles: JSON.stringify({}) });
    expect((await WorkspaceConsoleAddresses.of({}, [plain])).size).toBe(0);
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });
});
