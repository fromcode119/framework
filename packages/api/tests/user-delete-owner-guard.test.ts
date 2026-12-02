import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AccountRemoval, RequestContextUtils, TenantMembershipService } from '@fromcode119/core';
import { UserManagementService } from '@api/services/user-management-service';

/**
 * The owner seat is the one account `deleteUser` must refuse. Without this the platform can be left with
 * nobody able to administer it and no way to appoint anyone — the delete path had no checks of any kind.
 */
class FakeDb {
  deleted: any[] = [];

  constructor(private readonly rows: any[]) {}

  async find(_table: string, options: any) {
    return this.rows.filter(row => row.is_platform_owner === options?.where?.is_platform_owner);
  }

  async findOne(_table: string, where: any) {
    return this.rows.find(row => row.id === where.id) ?? null;
  }

  async update() { return undefined; }
  async delete(_table: string, where: any) { this.deleted.push(where); return true; }
}

describe('UserManagementService.deleteUser — platform owner', () => {
  let db: FakeDb;
  let service: UserManagementService;

  beforeEach(() => {
    db = new FakeDb([
      { id: 3, email: 'owner@x.test', is_platform_owner: true },
      { id: 7, email: 'admin@x.test', is_platform_owner: false },
    ]);
    service = new UserManagementService(db as any, {} as any, {} as any);
  });

  it('refuses to delete the platform owner, answering 409 and saying how to proceed', async () => {
    await expect(service.deleteUser(3)).rejects.toThrow(/owner cannot be deleted.*transfer ownership/i);
    await expect(service.deleteUser(3)).rejects.toMatchObject({ statusCode: 409 });
    expect(db.deleted).toEqual([]);
  });

  it('deletes an ordinary admin, erasing their data before the account row goes', async () => {
    const erase = vi.spyOn(AccountRemoval.prototype, 'erase').mockImplementation(async () => {
      expect(db.deleted).toEqual([]);
    });
    await expect(service.deleteUser(7)).resolves.toEqual({ removedFromSite: false });
    expect(erase).toHaveBeenCalledWith(7);
    expect(db.deleted).toEqual([{ id: 7 }]);
  });

  it('from inside a site, only removes an account that other sites hold too', async () => {
    const erase = vi.spyOn(AccountRemoval.prototype, 'erase');
    erase.mockClear();
    vi.spyOn(TenantMembershipService.prototype, 'listSharedUserIds').mockResolvedValue([7]);
    const revoke = vi.spyOn(TenantMembershipService.prototype, 'revoke').mockResolvedValue(undefined as never);
    const outcome = await RequestContextUtils.storage.run({ tenantId: 'a' } as never, () => service.deleteUser(7));
    expect(outcome).toEqual({ removedFromSite: true });
    expect(revoke).toHaveBeenCalledWith('7', 'a');
    expect(erase).not.toHaveBeenCalled();
    expect(db.deleted).toEqual([]);
  });

  it('keeps the account when its data could not be erased', async () => {
    vi.spyOn(AccountRemoval.prototype, 'erase').mockRejectedValue(new Error('not erased'));
    await expect(service.deleteUser(7)).rejects.toThrow('not erased');
    expect(db.deleted).toEqual([]);
  });
});
