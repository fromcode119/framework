import { describe, expect, it } from 'vitest';
import { TenantHostRole } from '@fromcode119/core';
import { AdminTenantResolver } from '@api/services/request/admin-tenant-resolver';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';

/**
 * A page a plugin serves on a site's own address works on that site, whatever the console in another tab
 * is switched to. A shop's till answered "not enabled for this site" as soon as its operator opened the
 * platform's second site.
 */
describe("a plugin's own page", () => {
  const site = (id: string) => ({ id, isActive: true, consolePath: '', roleFor: () => TenantHostRole.STOREFRONT });
  const tenants: any = {
    resolveByHost: async (host: string) => (host === 'shop.example' ? site('shop') : null),
    resolveById: async (id: string) => site(id),
  };
  const resolve = (claim: Record<string, unknown>, referer: string, member = ['shop', 'second']) => new AdminTenantResolver(
    { verifyToken: async () => claim } as any,
    tenants,
    { hasAccess: async (_user: string, id: string) => member.includes(id) } as any,
    new WorkspaceHostService(tenants),
  ).resolve({ headers: { host: 'shop.example', referer, cookie: 'fc_token=t', 'x-framework-client': 'admin-ui' } });

  const till = 'https://shop.example/api/plugins/till/app';

  it('acts on the site in its address when the session is in another site', async () => {
    expect((await resolve({ id: '1', tenantId: 'second' }, till)).tenant?.id).toBe('shop');
  });

  it('acts on it when the session has no site, as every session from before the second site', async () => {
    expect((await resolve({ id: '1' }, till)).tenant?.id).toBe('shop');
  });

  it('leaves the console on the same host in the site it is switched to', async () => {
    expect((await resolve({ id: '1', tenantId: 'second' }, 'https://shop.example/admin/plugins/till')).tenant?.id).toBe('second');
  });

  it('gives nobody a site they are not a member of, nor trusts a page on another host', async () => {
    expect((await resolve({ id: '1' }, till, ['second'])).tenant).toBeNull();
    expect((await resolve({ id: '1', tenantId: 'second' }, 'https://evil.example/api/plugins/till/app')).tenant?.id).toBe('second');
  });
});
