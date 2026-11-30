import { describe, expect, it } from 'vitest';
import { AccountSecurityRows } from '@core/security/account-security-rows';
import { AccountSecondFactorOnPlatformMigration } from '@core/database/migrations/078_account_second_factor_on_platform';

/** A second factor guards the account's sign-in on every site, so its rows are the platform's. */
describe('account second factor rows', () => {
  /** The settings table as row-level security shows it: a bound site sees its own rows, otherwise the platform's. */
  const settings = (rows: Array<{ key: string; value: string; tenant_id: string | null }>) => {
    let bound: string | null = null;
    const visible = (where: { key?: string }) => rows.filter((row) => row.tenant_id === bound && (!where.key || row.key === where.key));
    const scoped = async <T>(tenantId: string | null, work: () => Promise<T>) => {
      const before = bound;
      bound = tenantId;
      try { return await work(); } finally { bound = before; }
    };
    return {
      rows,
      db: {
        find: async (_t: string, options: { where: { key?: string } }) => visible(options.where),
        insert: async (_t: string, row: { key: string; value: string }) => { rows.push({ ...row, tenant_id: bound }); },
        update: async (_t: string, where: { key: string }, change: { value: string }) => { visible(where).forEach((row) => Object.assign(row, change)); },
        delete: async (_t: string, where: { key: string }) => { for (const row of visible(where)) rows.splice(rows.indexOf(row), 1); },
        withPlatformAdmin: <T>(work: () => Promise<T>) => scoped(null, work),
        withTenant: <T>(tenantId: string, work: () => Promise<T>) => scoped(tenantId, work),
      } as any,
    };
  };

  it('writes to the platform from inside a site, and reads it from any other', async () => {
    const { db, rows } = settings([]);
    await db.withTenant('acme', () => AccountSecurityRows.write(db, 'user:2:2fa_enabled', 'true'));
    expect(rows).toEqual([{ key: 'user:2:2fa_enabled', value: 'true', tenant_id: null }]);
    const seen: any = await db.withTenant('globex', () => AccountSecurityRows.read(db, 'user:2:2fa_enabled'));
    expect(seen?.value).toBe('true');
  });

  it('moves an enrolment left in a site to the platform, one site per account, and leaves a platform one alone', async () => {
    const { db, rows } = settings([
      { key: 'user:2:2fa_enabled', value: 'true', tenant_id: 'acme' },
      { key: 'user:2:totp_secret', value: 'acme-secret', tenant_id: 'acme' },
      { key: 'user:2:totp_secret', value: 'globex-secret', tenant_id: 'globex' },
      { key: 'user:2:2fa_enabled', value: 'true', tenant_id: 'globex' },
      { key: 'user:3:2fa_enabled', value: 'true', tenant_id: null },
      { key: 'user:3:totp_secret', value: 'platform-secret', tenant_id: null },
      { key: 'user:3:2fa_enabled', value: 'true', tenant_id: 'acme' },
      { key: 'user:3:totp_secret', value: 'old-secret', tenant_id: 'acme' },
    ]);
    const tenants = { forEachTenant: async (work: (id: string) => Promise<void>) => { for (const id of ['acme', 'globex']) await db.withTenant(id, () => work(id)); } };

    await new AccountSecondFactorOnPlatformMigration().up(db, undefined as any, tenants);

    const platform = rows.filter((row) => row.tenant_id === null).map((row) => `${row.key}=${row.value}`).sort();
    expect(platform).toEqual(['user:2:2fa_enabled=true', 'user:2:totp_secret=acme-secret', 'user:3:2fa_enabled=true', 'user:3:totp_secret=platform-secret']);
    expect(rows.filter((row) => row.tenant_id === 'acme' && row.key.startsWith('user:2:'))).toEqual([]);
  });
});
