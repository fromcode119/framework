import { describe, expect, it } from 'vitest';
import { RequestContextUtils, SystemConstants } from '@fromcode119/core';
import { UserManagementService } from '@api/services/user-management-service';
import { AccountEmailConfirmation } from '@api/services/account-email-confirmation';

/**
 * Confirming an account's email by hand writes the row sign-in reads: the ACCOUNT's, in the platform
 * partition (`tenant_id IS NULL`), whatever site the administrator is in. A site's own row would be read
 * by that site alone, and every other site would still refuse the account.
 */
class FakeDb {
  rows: Array<{ key: string; value: string; tenant_id: string | null }> = [];
  private platform = false;

  async withPlatformAdmin<T>(fn: () => Promise<T>): Promise<T> {
    this.platform = true;
    try { return await fn(); } finally { this.platform = false; }
  }

  private tenant(): string | null {
    return this.platform ? null : (RequestContextUtils.getTenantId() ?? null);
  }

  private visible() {
    return this.platform ? this.rows : this.rows.filter((row) => row.tenant_id === this.tenant());
  }

  async find(table: unknown, options: any) {
    if (table !== SystemConstants.TABLE.META) return [];
    return this.visible().filter((row) => row.key === options?.where?.key);
  }

  async findOne(table: unknown, where: any) {
    if (table !== SystemConstants.TABLE.META) return null;
    return this.visible().find((row) => row.key === where.key) ?? null;
  }

  async insert(table: unknown, row: any) {
    if (table === SystemConstants.TABLE.META) this.rows.push({ key: row.key, value: row.value, tenant_id: this.tenant() });
    return row;
  }

  async update(table: unknown, where: any, values: any) {
    for (const row of this.visible()) if (row.key === where.key) row.value = values.value;
    return true;
  }
}

const service = (db: FakeDb) => new UserManagementService(db as any, {} as any, {} as any);
const KEY = 'user:7:email_verified';

describe('confirming an account\'s email by hand', () => {
  it('from inside a site, writes the platform row sign-in reads', async () => {
    const db = new FakeDb();
    db.rows.push({ key: KEY, value: 'false', tenant_id: null });
    await RequestContextUtils.storage.run({ tenantId: 'site-a' } as any, () => new AccountEmailConfirmation(db as any).confirm(7));
    expect(db.rows).toEqual([{ key: KEY, value: 'true', tenant_id: null }]);
  });

  it('creates the platform row when the account has none yet', async () => {
    const db = new FakeDb();
    await RequestContextUtils.storage.run({ tenantId: 'site-a' } as any, () => new AccountEmailConfirmation(db as any).confirm(7));
    expect(db.rows).toEqual([{ key: KEY, value: 'true', tenant_id: null }]);
  });

  it('reads the account as unconfirmed only while its platform row says so', async () => {
    const db = new FakeDb();
    const read = (svc: UserManagementService) => (svc as any).emailConfirmation.isConfirmed(7);
    expect(await read(service(db))).toBe(true);
    db.rows.push({ key: KEY, value: 'false', tenant_id: null });
    expect(await read(service(db))).toBe(false);
    // A site's own row is not the account's: it decides nothing here, as it decides nothing at sign-in.
    db.rows.push({ key: KEY, value: 'true', tenant_id: 'site-a' });
    expect(await read(service(db))).toBe(false);
  });
});
