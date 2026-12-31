import { describe, expect, it } from 'vitest';
import { TenantHostRole } from '@fromcode119/core';
import { AdminTenantResolver } from '@api/services/request/admin-tenant-resolver';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';

/**
 * The console keeps one site for every tab. A page left open on the first site, after another tab moved to
 * the second, answered "Media not found" for a file it was showing.
 */
describe('a file downloaded from a console page', () => {
  const site = (id: string) => ({ id, isActive: true, consolePath: '', roleFor: () => TenantHostRole.STOREFRONT });
  const tenants: any = {
    resolveByHost: async () => null,
    resolveById: async (id: string) => (['first', 'second', 'foreign'].includes(id) ? site(id) : null),
  };
  const run = async (named: string, method = 'GET', member = ['first', 'second']) => {
    const req: any = {
      method,
      headers: { host: 'console.example', cookie: 'fc_token=t', 'x-framework-client': 'admin-ui', ...(named ? { 'x-framework-site': named } : {}) },
    };
    const { tenant } = await new AdminTenantResolver(
      { verifyToken: async () => ({ id: '1', tenantId: 'second' }) } as any,
      tenants,
      { hasAccess: async (_user: string, id: string) => member.includes(id), isPlatformAdminAccount: async () => false } as any,
      new WorkspaceHostService(tenants),
    ).resolve(req);
    return { site: tenant?.id, session: req.pluginPageSession };
  };

  it('comes from the site the page was opened for, for the account the session names', async () => {
    expect(await run('first')).toEqual({ site: 'first', session: { userId: '1', tenantId: 'second' } });
  });

  it("comes from the session's site when the page names none, the same one, the platform or an unknown one", async () => {
    for (const named of ['', 'second', '@platform', 'missing']) expect(await run(named)).toEqual({ site: 'second', session: undefined });
  });

  it('never comes from a site the account is not a member of', async () => {
    expect((await run('foreign')).site).toBe('second');
  });

  it('leaves a write in the site of the session, where the mismatch is refused', async () => {
    expect((await run('first', 'POST')).site).toBe('second');
  });
});
