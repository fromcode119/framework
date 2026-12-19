import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConsoleRoles, RequestContextUtils, TenantMembershipService } from '@fromcode119/core';
import { SiteMemberInvitation } from '@api/services/site-member-invitation';
import { SiteMemberInvitationError } from '@api/services/site-member-invitation-error';

/**
 * Adding a person from a site's Team page: an address that already has a console account is given the
 * role on THAT account; a new address gets a new account, and an account the site could not give the
 * role to is removed again instead of being left behind.
 */
function dbWith(consoleAccount: Record<string, unknown> | null, memberships: Record<string, unknown>[] = [{ user_id: '3', tenant_id: 'ws-b', state: 'active', roles: '["admin"]' }], platformAdmin = false) {
  return {
    withPlatformAdmin: vi.fn(async (fn: () => unknown) => fn()),
    findOne: vi.fn(async (_table: string, where: Record<string, unknown>) => (where.is_platform_admin ? (platformAdmin ? consoleAccount : null) : consoleAccount)),
    find: vi.fn(async () => memberships),
    delete: vi.fn(async () => undefined),
  };
}

function inSite(tenantId: string, opensConsole = true) {
  vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue(tenantId);
  vi.spyOn(ConsoleRoles.prototype, 'open').mockResolvedValue(opensConsole);
}

afterEach(() => vi.restoreAllMocks());

describe('SiteMemberInvitation', () => {
  it('gives the role to the console account the address already has, and makes no second account', async () => {
    inSite('ws-a');
    const grant = vi.spyOn(TenantMembershipService.prototype, 'grant').mockResolvedValue(undefined);
    const db = dbWith({ id: 3, email: 'b@test.localhost', account_scope: 'console' });
    const users = { saveUser: vi.fn() };

    const added = await new SiteMemberInvitation(db, users).add({ email: 'b@test.localhost', roles: ['manager'] });

    expect(added).toEqual({ id: 3, joined: true });
    expect(users.saveUser).not.toHaveBeenCalled();
    expect(grant).toHaveBeenCalledWith('3', 'ws-a', ['manager']);
  });

  it('makes a new account for a new address and gives it the role', async () => {
    inSite('ws-a');
    const grant = vi.spyOn(TenantMembershipService.prototype, 'grant').mockResolvedValue(undefined);
    const users = { saveUser: vi.fn(async () => 12) };

    const added = await new SiteMemberInvitation(dbWith(null), users).add({ email: 'new@test.localhost', roles: ['manager'] });

    expect(added).toEqual({ id: 12, joined: false });
    expect(grant).toHaveBeenCalledWith('12', 'ws-a', ['manager']);
  });

  it('removes the account it made when the role is refused, so nothing is left behind', async () => {
    inSite('ws-a');
    vi.spyOn(TenantMembershipService.prototype, 'grant').mockRejectedValue(new Error('Refused'));
    const db = dbWith(null);

    await expect(new SiteMemberInvitation(db, { saveUser: vi.fn(async () => 12) }).add({ email: 'new@test.localhost', roles: ['manager'] }))
      .rejects.toThrow('Refused');
    expect(db.delete).toHaveBeenCalledTimes(2);
  });

  it('does not link a role that opens no console to someone else\'s console account', async () => {
    inSite('ws-a', false);
    vi.spyOn(TenantMembershipService.prototype, 'grant').mockResolvedValue(undefined);
    const db = dbWith({ id: 3 });
    const users = { saveUser: vi.fn(async () => 14) };

    expect(await new SiteMemberInvitation(db, users).add({ email: 'b@test.localhost', roles: ['user'] })).toEqual({ id: 14, joined: false });
    expect(db.findOne).not.toHaveBeenCalled();
  });

  it('refuses someone already on this team, so an invite never rewrites a member\'s roles', async () => {
    inSite('ws-a');
    const grant = vi.spyOn(TenantMembershipService.prototype, 'grant');
    const db = dbWith({ id: 3 }, [{ user_id: '3', tenant_id: 'ws-a', state: 'active', roles: '["admin"]' }]);

    await expect(new SiteMemberInvitation(db, { saveUser: vi.fn() }).add({ email: 'b@test.localhost', roles: ['viewer'] }))
      .rejects.toMatchObject({ code: SiteMemberInvitationError.ALREADY_MEMBER });
    expect(grant).not.toHaveBeenCalled();
  });

  it('does not link an account no other site holds, which this site could then rewrite', async () => {
    inSite('ws-a');
    const grant = vi.spyOn(TenantMembershipService.prototype, 'grant');

    await expect(new SiteMemberInvitation(dbWith({ id: 3 }, []), { saveUser: vi.fn() }).add({ email: 'b@test.localhost', roles: ['manager'] }))
      .rejects.toMatchObject({ code: SiteMemberInvitationError.ACCOUNT_NOT_SHARED });
    expect(grant).not.toHaveBeenCalled();
  });

  it('does not link the platform administrator', async () => {
    inSite('ws-a');
    await expect(new SiteMemberInvitation(dbWith({ id: 3 }, undefined, true), { saveUser: vi.fn() }).add({ email: 'b@test.localhost', roles: ['manager'] }))
      .rejects.toMatchObject({ code: SiteMemberInvitationError.ACCOUNT_NOT_SHARED });
  });

  it('outside any site makes a platform account, as before', async () => {
    vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue(undefined as never);
    const grant = vi.spyOn(TenantMembershipService.prototype, 'grant');
    const users = { saveUser: vi.fn(async () => 20) };

    expect(await new SiteMemberInvitation(dbWith(null), users).add({ email: 'p@test.localhost' })).toEqual({ id: 20, joined: false });
    expect(grant).not.toHaveBeenCalled();
  });

  it('gives the person only the role here: nothing on any other site, so this site keeps their account to itself', async () => {
    inSite('ws-a');
    const grant = vi.spyOn(TenantMembershipService.prototype, 'grant').mockResolvedValue(undefined);

    await new SiteMemberInvitation(dbWith(null), { saveUser: vi.fn(async () => 12) }).add({ email: 'new@test.localhost', roles: ['manager'] });
    await new SiteMemberInvitation(dbWith({ id: 3 }), { saveUser: vi.fn() }).add({ email: 'b@test.localhost', roles: ['manager'] });

    expect(grant.mock.calls).toEqual([['12', 'ws-a', ['manager']], ['3', 'ws-a', ['manager']]]);
  });
});
