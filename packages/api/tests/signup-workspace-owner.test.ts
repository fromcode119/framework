import { TenantMembersService } from '@api/services/tenants/tenant-members-service';

/**
 * The person who signs up on a site gets a workspace of their own. Their account belongs to that site, not to
 * the new workspace and not to the console, and it must still become the workspace's administrator.
 */
describe('the owner of a workspace made at sign-up', () => {
  const account = { id: 7, email: 'owner@mail.test', account_scope: 'site:seller' };

  function members() {
    const granted: string[] = [];
    const db: any = {
      findOne: async (_table: string, where: any) => {
        if (where.id === 'new-workspace') return { id: 'new-workspace' };
        return Object.entries(where).every(([key, value]) => (account as any)[key] === value) ? account : null;
      },
    };
    const memberships: any = { grant: async (userId: string) => { granted.push(userId); } };
    return { service: new TenantMembersService(db, memberships, {} as any), granted };
  }

  it('is the account that signed up', async () => {
    const { service, granted } = members();
    await service.addMember('new-workspace', 'owner@mail.test', ['admin'], '7');
    expect(granted).toEqual(['7']);
  });

  it('is never found by email alone in another site', async () => {
    const { service, granted } = members();
    await expect(service.addMember('new-workspace', 'owner@mail.test', ['admin'])).rejects.toThrow(/No account/);
    expect(granted).toEqual([]);
  });

  it('is refused when the account named does not hold that email', async () => {
    const { service } = members();
    await expect(service.addMember('new-workspace', 'someone.else@mail.test', ['admin'], '7')).rejects.toThrow(/No account/);
  });
});
