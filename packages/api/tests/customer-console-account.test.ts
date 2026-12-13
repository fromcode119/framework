import { describe, expect, it } from 'vitest';
import { TenantRecord } from '@fromcode119/core';
import { AdminTenantResolver } from '@api/services/request/admin-tenant-resolver';
import { WorkspaceHostService } from '@api/services/request/workspace-host-service';

/**
 * A customers' console holds the person's account with the site that sold the workspace. Those pages
 * speak to the SITE, as its visitor, with the console session: only on the host the site declared its
 * customers' console, and only for a session that console itself would accept — a workspace this site
 * sold that person. Anything else is an ordinary storefront request with no console session in it.
 */
const site = (over: Record<string, unknown> = {}) => TenantRecord.from({
  id: 'product', slug: 'product', primary_host: 'product.example', state: 'active', visibility: 'public', kind: 'site',
  host_aliases: JSON.stringify(['app.product.example']),
  host_roles: JSON.stringify({ 'app.product.example': 'customer-console' }),
  ...over,
});

const other = TenantRecord.from({ id: 'other', slug: 'other', primary_host: 'other.example', state: 'active', kind: 'site' });

const resolver = (record: TenantRecord, claim: Record<string, unknown> | null, sold: string[]) => new AdminTenantResolver(
  { verifyToken: async () => { if (!claim) throw new Error('expired'); return claim; } } as never,
  {} as never,
  {} as never,
  new WorkspaceHostService({ resolveByHost: async (host: string) => [record, other].find((tenant) => tenant.hosts().includes(host)) ?? null } as never),
  async (siteId) => (siteId === record.id ? sold : []),
);

const request = (host: string, cookie = 'fc_token=t') => ({ headers: { host, cookie, 'x-framework-client': 'frontend-ui' }, cookies: {}, get: () => undefined }) as any;

describe('The account in a customers\' console', () => {
  it('acts for the workspace this site sold the person', async () => {
    expect(await resolver(site(), { id: '7', tenantId: 'ws-ana' }, ['ws-ana']).customerConsoleWorkspace(request('app.product.example'), site())).toBe('ws-ana');
  });

  it('does not act for a workspace this site did not sell', async () => {
    expect(await resolver(site(), { id: '7', tenantId: 'ws-other' }, ['ws-ana']).customerConsoleWorkspace(request('app.product.example'), site())).toBe('');
  });

  it('does not act once the sale is gone', async () => {
    expect(await resolver(site(), { id: '7', tenantId: 'ws-ana' }, []).customerConsoleWorkspace(request('app.product.example'), site())).toBe('');
  });

  it('does not act on the site\'s own storefront host', async () => {
    expect(await resolver(site(), { id: '7', tenantId: 'ws-ana' }, ['ws-ana']).customerConsoleWorkspace(request('product.example'), site())).toBe('');
  });

  it('does not act for another site resolved for the request', async () => {
    expect(await resolver(site(), { id: '7', tenantId: 'ws-ana' }, ['ws-ana']).customerConsoleWorkspace(request('app.product.example'), other)).toBe('');
  });

  it('does not act without a session, or with one that no longer verifies', async () => {
    expect(await resolver(site(), { id: '7', tenantId: 'ws-ana' }, ['ws-ana']).customerConsoleWorkspace(request('app.product.example', ''), site())).toBe('');
    expect(await resolver(site(), null, ['ws-ana']).customerConsoleWorkspace(request('app.product.example'), site())).toBe('');
  });
});
