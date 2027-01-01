import { describe, expect, it } from 'vitest';
import { AdminScopeHeaderConstants } from '@fromcode119/core';
import { AdminTenantResolver } from '@api/services/request/admin-tenant-resolver';
import { SiteBehindPlatformPage } from '@api/services/request/site-behind-platform-page';

/** A platform page is served with no site bound; the session's own is only named, and only to someone who may enter it. */
describe("a request from one of the platform's pages", () => {
  const resolve = async (options: { access?: boolean; owner?: boolean; workspace?: string; header?: string } = {}) => {
    const auth: any = { verifyToken: async () => ({ id: '1', iat: 1, tenantId: 'shop' }) };
    const tenants: any = { resolveById: async (id: string) => ({ id, isActive: true }) };
    const memberships: any = { hasAccess: async () => options.access !== false, isPlatformAdminAccount: async () => options.owner !== false };
    const hosts: any = { resolve: async () => (options.workspace ? { id: options.workspace } : null), customerConsoleSite: async () => null, pluginPageSite: async () => null };
    const req: any = { headers: { cookie: 'fc_token=t', [AdminScopeHeaderConstants.NAME.toLowerCase()]: options.header ?? AdminScopeHeaderConstants.PLATFORM }, cookies: {} };
    const result = await new AdminTenantResolver(auth, tenants, memberships, hosts).resolve(req);
    return { result, behind: SiteBehindPlatformPage.of(req) };
  };

  it('binds no site and remembers the one behind it', async () => {
    const { result, behind } = await resolve();
    expect(result.tenant).toBeNull();
    expect(String(result.reason)).toBe('no_tenant_selected');
    expect(behind).toBe('shop');
  });

  it('is not granted to anyone but whoever runs the platform: they stay in their own site', async () => {
    const { result, behind } = await resolve({ owner: false });
    expect(result.tenant?.id).toBe('shop');
    expect(behind).toBe('');
  });

  it('names no site the account may no longer enter', async () => {
    expect((await resolve({ access: false })).behind).toBe('');
  });

  it('changes nothing on an address bound to one site, nor for any other value', async () => {
    expect((await resolve({ workspace: 'hub' })).result.tenant?.id).toBe('hub');
    expect((await resolve({ header: 'other' })).result.tenant?.id).toBe('shop');
  });
});
