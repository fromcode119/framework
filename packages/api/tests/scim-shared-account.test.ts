import { describe, expect, it, vi } from 'vitest';
import { ScimService } from '@api/services/scim-service';
import { RequestContextUtils, TenantMembershipService } from '@fromcode119/core';

/** A site's directory must not rewrite or suspend an account that other sites hold too. */
describe('ScimService — an account shared with another site', () => {
  const build = () => {
    const users = {
      siteSharingAccount: vi.fn(async () => 'a'),
      saveUser: vi.fn(),
      getUser: vi.fn(async () => ({ id: 7, email: 'ana@example.invalid', accountStatus: 'active' })),
    };
    const db = { find: async () => [{ user_id: '7', tenant_id: 'a', state: 'active' }] };
    return { users, scim: new ScimService(users as never, db) };
  };
  const inSite = <T>(work: () => Promise<T>) => RequestContextUtils.storage.run({ tenantId: 'a' } as never, work);

  it('changes nothing on a rename', async () => {
    const { users, scim } = build();
    const result = await inSite(() => scim.replace('7', { userName: 'other@example.invalid' }));
    expect(users.saveUser).not.toHaveBeenCalled();
    expect(result?.userName).toBe('ana@example.invalid');
  });

  it('removes only this site\'s membership on deprovision', async () => {
    const { users, scim } = build();
    const revoke = vi.spyOn(TenantMembershipService.prototype, 'revoke').mockResolvedValue(undefined as never);
    const result = await inSite(() => scim.patch('7', { Operations: [{ op: 'replace', path: 'active', value: false }] }));
    expect(revoke).toHaveBeenCalledWith('7', 'a');
    expect(users.saveUser).not.toHaveBeenCalled();
    expect(result?.active).toBe(false);
  });
});
