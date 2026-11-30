import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemConstants, TenantMode } from '@fromcode119/core';
import { McpTokenRecord } from '@api/controllers/mcp/mcp-token-record';
import { ApiKeyOwnerAccess } from '@api/services/request/api-key-owner-access';

/** A key is never more than its owner: a site's customer must not reach another site with a key of their own. */
describe('ApiKeyOwnerAccess', () => {
  const users: Record<string, unknown> = { '1': { id: 1, is_platform_admin: true }, '2': { id: 2, is_platform_admin: false } };
  const memberships: Record<string, string> = { '2:acme': 'active', '2:initech': 'revoked' };
  const db = {
    findOne: async (table: string, where: Record<string, string>) => {
      if (table === SystemConstants.TABLE.USERS) return users[String(where.id)] ?? null;
      if (table === SystemConstants.TABLE.TENANTS) return { id: where.id };
      const state = memberships[`${where.user_id}:${where.tenant_id}`];
      return state ? { user_id: where.user_id, tenant_id: where.tenant_id, state, roles: '[]' } : null;
    },
  };
  const key = (userId: number, tenantId: string | null) => new McpTokenRecord('t', userId, 'x', undefined, null, tenantId, false);

  beforeEach(() => { vi.spyOn(TenantMode, 'isEnabled').mockReturnValue(true); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('refuses a key for every site unless its owner is the platform administrator', async () => {
    expect(await ApiKeyOwnerAccess.allows(db, key(2, null), 'globex')).toBe(false);
    expect(await ApiKeyOwnerAccess.allows(db, key(2, null), 'acme')).toBe(false);
    expect(await ApiKeyOwnerAccess.allows(db, key(1, null), 'globex')).toBe(true);
  });

  it('lets a site key act only while its owner may enter that site', async () => {
    expect(await ApiKeyOwnerAccess.allows(db, key(2, 'acme'), 'acme')).toBe(true);
    expect(await ApiKeyOwnerAccess.allows(db, key(2, 'initech'), 'initech')).toBe(false);
    expect(await ApiKeyOwnerAccess.allows(db, key(2, 'globex'), 'globex')).toBe(false);
  });

  it('asks nothing where there are no sites', async () => {
    vi.spyOn(TenantMode, 'isEnabled').mockReturnValue(false);
    expect(await ApiKeyOwnerAccess.allows(db, key(2, null), '')).toBe(true);
  });
});
