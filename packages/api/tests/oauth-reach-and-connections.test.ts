import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'crypto';
import { McpTokenClient } from '@api/controllers/mcp/mcp-token-client';
import { McpTokenService } from '@api/controllers/mcp/mcp-token-service';
import { McpTokenStore } from '@api/controllers/mcp/mcp-token-store';
import { OAuthScopeCatalog } from '@api/controllers/oauth/oauth-scope-catalog';
import { OAuthClientRegistry } from '@api/controllers/oauth/oauth-client-registry';
import { OAuthController } from '@api/controllers/oauth/oauth-controller';

/** Every person connects an app with THEIR rights: an administrator opens more than a customer. */
describe('OAuthScopeCatalog.reach', () => {
  const catalog = new OAuthScopeCatalog({
    toolNames: () => ['ledger.invoices.list', 'ledger.invoices.get', 'ledger.payouts.create', 'content.pages.list'],
    tools: () => [
      { name: 'ledger.invoices.list', permission: 'ledger:read' },
      { name: 'ledger.invoices.get', permission: 'ledger:read' },
      { name: 'ledger.payouts.create', permission: 'ledger:pay' },
      { name: 'content.pages.list', permission: 'content:read' },
    ],
    extensionName: (slug) => (slug === 'ledger' ? 'Ledger' : ''),
  });
  const holding = (granted: string[]) => async (permission: string) => granted.includes('*') || granted.includes(permission);

  it('opens a whole area to an account that holds every permission in it', async () => {
    expect(await catalog.reach(['ledger.*'], {}, holding(['*']))).toEqual([{ scope: 'ledger.*', extension: 'Ledger', whole: true, usable: 3, total: 3 }]);
  });

  it('counts only the actions an ordinary account may use', async () => {
    const [ledger, content] = await catalog.reach(['ledger.*', 'content.*'], {}, holding(['ledger:read']));
    expect(ledger).toMatchObject({ usable: 2, total: 3 });
    expect(content).toMatchObject({ usable: 0, total: 1 });
  });

  it('asks about each permission once, and a failing check counts as not held', async () => {
    const may = vi.fn(async (permission: string) => { if (permission === 'ledger:pay') throw new Error('down'); return true; });
    const [ledger] = await catalog.reach(['ledger.*', 'ledger.invoices.get'], {}, may);
    expect(ledger.usable).toBe(2);
    expect(may).toHaveBeenCalledTimes(2);
  });
});

describe('McpTokenService connections of one person', () => {
  const setup = () => {
    const rows = new Map<string, any>();
    const db = {
      insert: vi.fn(async (_t: string, row: any) => { rows.set(row.key, row); return row; }),
      findOne: vi.fn(async (_t: string, where: any) => rows.get(where.key) || null),
      update: vi.fn(async (_t: string, where: any, patch: any) => { const row = rows.get(where.key); if (!row) return null; rows.set(where.key, { ...row, ...patch }); return rows.get(where.key); }),
      delete: vi.fn(async (_t: string, where: any) => rows.delete(where.key)),
      withPlatformAdmin: <T>(fn: () => Promise<T>) => fn(),
      withTenant: <T>(_id: string, fn: () => Promise<T>) => fn(),
    };
    return new McpTokenService(new McpTokenStore(db));
  };
  const app = (name: string) => new McpTokenClient(name, `ref-${name}`);

  it('lists only the apps this person allowed on this site, never hand-made keys or anyone else\'s', async () => {
    const tokens = setup();
    await tokens.issue(7, 'Books', ['ledger.*'], null, 'acme', app('Books'));
    await tokens.issue(8, 'Books', ['ledger.*'], null, 'acme', app('Books'));
    await tokens.issue(7, 'Other site', ['ledger.*'], null, 'beta', app('Books'));
    await tokens.issue(7, 'by hand', [], null, 'acme');
    const mine = await tokens.connectionsOf(7, 'acme');
    expect(mine.map((t) => [t.client?.name, t.userId, t.site])).toEqual([['Books', 7, 'acme']]);
    expect(await tokens.connectionsOf(0, 'acme')).toEqual([]);
  });

  it('lets a person disconnect their own app and nobody else\'s', async () => {
    const tokens = setup();
    const theirs = await tokens.issue(8, 'Books', ['ledger.*'], null, 'acme', app('Books'));
    const mine = await tokens.issue(7, 'Books', ['ledger.*'], null, 'acme', app('Books'));
    const byHand = await tokens.issue(7, 'by hand', [], null, 'acme');
    expect(await tokens.revokeConnection(theirs.tokenId, 7, 'acme')).toBe(false);
    expect(await tokens.revokeConnection(byHand.tokenId, 7, 'acme')).toBe(false);
    expect(await tokens.revokeConnection(mine.tokenId, 7, 'beta')).toBe(false);
    expect(await tokens.revokeConnection(mine.tokenId, 7, 'acme')).toBe(true);
    expect(await tokens.connectionsOf(7, 'acme')).toEqual([]);
    expect(await tokens.connectionsOf(8, 'acme')).toHaveLength(1);
  });
});

describe('OAuthController consent goes by the roles in effect on this site', () => {
  const signer = {
    async generateGrantToken(claims: { userId: string | number; purpose: string; scope: string }) { return `${claims.userId}|${claims.purpose}|${claims.scope}`; },
    async verifyGrantToken(token: string, expected: { userId: string | number; purpose: string; scope: string }) { return token === `${expected.userId}|${expected.purpose}|${expected.scope}`; },
  };
  const catalog = new OAuthScopeCatalog({
    toolNames: () => ['ledger.invoices.list'],
    tools: () => [{ name: 'ledger.invoices.list', permission: 'ledger:read' }],
    extensionName: () => 'Ledger',
  });
  // The account is an administrator GLOBALLY; on this site its roles in effect are only `customer`.
  const permissions = { hasPermissionForRoles: vi.fn(async (roles: string[]) => roles.includes('admin')) };

  it('offers nothing when the site roles carry no permission, whatever the global roles say', async () => {
    const registry = new OAuthClientRegistry(signer);
    const { clientId } = await registry.register({ client_name: 'Books', redirect_uris: ['http://127.0.0.1/callback'] });
    const verifier = 'v'.repeat(50);
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const controller = new OAuthController(registry, catalog, {} as never, {} as never, { isPlatformAdminAccount: async () => true }, { get: async () => null }, permissions);
    const query = { response_type: 'code', client_id: clientId, redirect_uri: 'http://127.0.0.1:5000/callback', code_challenge: challenge, code_challenge_method: 'S256', scope: 'ledger.*', state: 's' };
    const res: any = { json: vi.fn(), status: vi.fn() };
    res.status.mockReturnValue(res);
    await controller.describe({ query, user: { id: 9, email: 'x@y', roles: ['customer'], globalRoles: ['admin'] }, headers: { host: 'portal.example.com' }, protocol: 'https' }, res);
    expect(res.json.mock.calls[0][0].scopes[0]).toMatchObject({ scope: 'ledger.*', usable: 0, total: 1 });
    expect(permissions.hasPermissionForRoles).toHaveBeenCalledWith(['customer'], 'ledger:read');
  });
});
