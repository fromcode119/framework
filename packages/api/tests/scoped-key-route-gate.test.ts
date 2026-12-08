import { describe, expect, it } from 'vitest';
import { ScopedKeyRouteGate } from '@api/server/scoped-key-route-gate';

/** An app's key reaches only the extensions the person approved — the consent page's promise. */
describe('ScopedKeyRouteGate', () => {
  const collections: Record<string, { pluginSlug: string }> = {
    fcp_finance_invoices: { pluginSlug: 'finance' },
    fcp_shop_orders: { pluginSlug: 'shop' },
    users: { pluginSlug: 'system' },
  };
  const manager = {
    getCollection: (slug: string) => collections[slug] ?? null,
    getCollections: () => Object.entries(collections).map(([slug, c]) => ({ slug, ...c })),
    getPlugins: () => [{ manifest: { slug: 'finance' } }, { manifest: { slug: 'shop' } }],
  };
  const gate = new ScopedKeyRouteGate(manager as never);
  const scopes = ['finance.*'];

  it('lets through the approved extension\'s routes and collections, and the tool surface', () => {
    expect(gate.allows('/api/plugins/finance/invoices/12/pdf', scopes)).toBe(true);
    expect(gate.allows('/api/collections/fcp_finance_invoices', scopes)).toBe(true);
    expect(gate.allows('/api/finance/invoices', scopes)).toBe(true);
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

  it('opens no route for a scope that names one tool', () => {
    expect(gate.allows('/api/plugins/finance/invoices', ['finance.invoices.list'])).toBe(false);
  });

  it('leaves a request without app scopes alone', () => {
    const calls: string[] = [];
    gate.middleware()({ user: { isApiKey: true }, path: '/api/auth/me' }, {}, () => calls.push('next'));
    gate.middleware()({ user: { isApiKey: false, appScopes: ['finance.*'] }, path: '/api/auth/me' }, {}, () => calls.push('next'));
    expect(calls).toEqual(['next', 'next']);
  });
});
