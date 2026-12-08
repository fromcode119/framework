import { describe, expect, it } from 'vitest';
import { ScopedKeyRouteGate } from '@api/server/scoped-key-route-gate';

/** An app's key reaches only the extensions the person approved — the consent page's promise. */
describe('ScopedKeyRouteGate', () => {
  const collections: Record<string, { pluginSlug: string }> = {
    fcp_ledger_invoices: { pluginSlug: 'ledger' },
    fcp_shop_orders: { pluginSlug: 'shop' },
    users: { pluginSlug: 'system' },
  };
  const manager = {
    getCollection: (slug: string) => collections[slug] ?? null,
    getCollections: () => Object.entries(collections).map(([slug, c]) => ({ slug, ...c })),
    getPlugins: () => [{ manifest: { slug: 'ledger' } }, { manifest: { slug: 'shop' } }],
  };
  const gate = new ScopedKeyRouteGate(manager as never);
  const scopes = ['ledger.*'];

  it('lets through the approved extension\'s routes and collections, and the tool surface', () => {
    expect(gate.allows('/api/plugins/ledger/invoices/12/pdf', scopes)).toBe(true);
    expect(gate.allows('/api/collections/fcp_ledger_invoices', scopes)).toBe(true);
    expect(gate.allows('/api/ledger/invoices', scopes)).toBe(true);
    expect(gate.allows('/api/mcp/tools', scopes)).toBe(true);
  });

  it('refuses another extension, the platform\'s own collections and routes, and GraphQL', () => {
    expect(gate.allows('/api/plugins/shop/orders', scopes)).toBe(false);
    expect(gate.allows('/api/collections/fcp_shop_orders', scopes)).toBe(false);
    expect(gate.allows('/api/collections/users', scopes)).toBe(false);
    expect(gate.allows('/api/system/admin/users', scopes)).toBe(false);
    expect(gate.allows('/api/auth/me', scopes)).toBe(false);
    expect(gate.allows('/api/graphql', scopes)).toBe(false);
  });

  it('refuses the platform\'s management routes for the approved extension', () => {
    for (const path of ['/api/plugins/ledger', '/api/plugins/ledger/toggle', '/api/plugins/ledger/config', '/api/plugins/ledger/settings', '/api/plugins/ledger/settings/reset', '/api/plugins/ledger/logs']) {
      expect(gate.allows(path, scopes)).toBe(false);
    }
  });

  it('is not walked past by a change of case', () => {
    expect(gate.allows('/api/plugins/ledger/TOGGLE', scopes)).toBe(false);
    expect(gate.allows('/api/plugins/Ledger/Settings/Reset', scopes)).toBe(false);
    expect(gate.allows('/API/system/admin/users', scopes)).toBe(false);
    expect(gate.allows('/api/Collections/USERS', scopes)).toBe(false);
  });

  it('matches the tool surface at its exact mount only', () => {
    expect(gate.allows('/api/system/admin/users/mcp/x', scopes)).toBe(false);
    expect(gate.allows('/api/plugins/shop/mcp/x', scopes)).toBe(false);
    expect(gate.allows('/api/mcp', scopes)).toBe(true);
    expect(gate.allows('/mcp/tools', scopes)).toBe(false);
  });

  it('opens only the key routes under the MCP prefix, never the token management beside them', () => {
    for (const path of ['/api/mcp', '/api/mcp/tools', '/api/mcp/tools/call', '/api/mcp/sites', '/api/v1/mcp/tools']) {
      expect(gate.allows(path, scopes)).toBe(true);
    }
    for (const path of ['/api/mcp/tokens', '/api/mcp/tokens/abc', '/api/MCP/Tokens', '/api/mcp/scopes', '/api/mcp/anything']) {
      expect(gate.allows(path, scopes)).toBe(false);
    }
  });

  it('opens no route for a scope that names one tool', () => {
    expect(gate.allows('/api/plugins/ledger/invoices', ['ledger.invoices.list'])).toBe(false);
  });

  it('leaves a request without app scopes alone', () => {
    const calls: string[] = [];
    gate.middleware()({ user: { isApiKey: true }, path: '/api/auth/me' }, {}, () => calls.push('next'));
    gate.middleware()({ user: { isApiKey: false, appScopes: ['ledger.*'] }, path: '/api/auth/me' }, {}, () => calls.push('next'));
    expect(calls).toEqual(['next', 'next']);
  });
});
