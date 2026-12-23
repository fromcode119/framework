import { describe, expect, it } from 'vitest';
import { Schema } from '@fromcode119/database';
import { PlatformRoleHolders } from '@api/services/platform-role-holders';

const db = (rows: unknown[], accounts: unknown[]) => ({ find: async (table: unknown) => (table === Schema.users ? accounts : rows) });

describe('PlatformRoleHolders', () => {
  it('counts an account whose role is only on the account itself, and one named in both places once', async () => {
    const holders = await PlatformRoleHolders.read(db(
      [{ userId: 2, roleSlug: 'editor' }, { userId: 3, roleSlug: 'editor' }],
      [{ id: 1, roles: ['admin'] }, { id: 2, roles: ['editor'] }, { id: 3, roles: null }],
    ));
    expect([holders.holdersOf('admin'), holders.holdersOf('editor'), holders.holdersOf('user')]).toEqual([1, 2, 0]);
  });
});
