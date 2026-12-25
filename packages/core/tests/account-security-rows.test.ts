import { describe, expect, it } from 'vitest';
import { SystemConstants } from '@core/constants/system.constants';
import { AccountSecurityRows } from '@core/security/account-security-rows';
import { AccountSecondFactorOnPlatformMigration } from '@core/database/migrations/078_account_second_factor_on_platform';

/** A second factor guards the account's sign-in on every site, so its rows are the platform's. */
describe('account second factor rows', () => {
  /** The settings table as row-level security shows it: a bound site sees its own rows, otherwise the platform's. */
  const settings = (rows: Array<{ key: string; value: string; tenant_id: string | null }>, members: Record<number, string[]> = {}, operators: number[] = []) => {
    let bound: string | null = null;
    const visible = (where: { key?: string | { in: string[] } }) => rows.filter((row) => row.tenant_id === bound && (!where.key || (Object(where.key) === where.key ? (where.key as { in: string[] }).in.includes(row.key) : row.key === where.key)));
    const scoped = async <T>(tenantId: string | null, work: () => Promise<T>) => {
      const before = bound;
      bound = tenantId;
      try { return await work(); } finally { bound = before; }
    };
    return {
      rows,
      db: {
        find: async (table: string, options: { where: { key?: string; user_id?: string } }) => (table === SystemConstants.TABLE.TENANT_MEMBERSHIPS
          ? (members[Number(options.where.user_id)] ?? []).map((tenant_id) => ({ tenant_id }))
          : visible(options.where)),
        findOne: async (table: string, where: { key?: string; id?: number }) => (table === SystemConstants.TABLE.USERS
          ? { id: where.id, is_platform_admin: operators.includes(Number(where.id)) }
          : visible(where)[0] ?? null),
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

  it('reads one factor\'s rows together exactly as it reads them one by one, never a mix of platform and site', async () => {
    const row = (name: string, value: string, tenant_id: string | null) => ({ key: `user:2:${name}`, value, tenant_id });
    const keys = ['user:2:2fa_enabled', 'user:2:2fa_recovery_codes'];
    for (const rows of [
      [],
      [row('2fa_enabled', 'true', null), row('2fa_recovery_codes', 'p', null)],
      [row('2fa_enabled', 'true', 'acme'), row('2fa_recovery_codes', 's', 'acme')],
      [row('2fa_enabled', 'true', null), row('2fa_recovery_codes', 'planted', 'acme')],
      [row('2fa_recovery_codes', 'planted', 'acme')],
      [row('2fa_enabled', 'false', null), row('2fa_enabled', 'true', 'acme'), row('2fa_recovery_codes', 's', 'acme')],
    ]) {
      const { db } = settings(rows);
      await db.withTenant('acme', async () => {
        const together = await AccountSecurityRows.readTogether(db, keys);
        for (const key of keys) expect(together.get(key)?.value).toBe((await AccountSecurityRows.read(db, key))?.value);
      });
    }
  });

  const enrolment = (userId: number, tenantId: string | null, secret: string) => [
    { key: `user:${userId}:2fa_enabled`, value: 'true', tenant_id: tenantId },
    { key: `user:${userId}:totp_secret`, value: secret, tenant_id: tenantId },
  ];

  it('moves only the enrolment of an account its site owns alone', async () => {
    const { db, rows } = settings(
      [...enrolment(2, 'acme', 'own'), ...enrolment(3, 'acme', 'shared'), ...enrolment(4, 'acme', 'operator'), ...enrolment(5, null, 'platform'), ...enrolment(5, 'acme', 'old'), ...enrolment(6, 'acme', 'stranger')],
      { 2: ['acme'], 3: ['acme', 'globex'], 4: ['acme'], 5: ['acme'], 6: [] },
      [4],
    );
    const tenants = { forEachTenant: async (work: (id: string) => Promise<void>) => { for (const id of ['acme', 'globex']) await db.withTenant(id, () => work(id)); } };

    await new AccountSecondFactorOnPlatformMigration().up(db, undefined as any, tenants);

    const secrets = (tenantId: string | null) => rows.filter((row) => row.tenant_id === tenantId && row.key.endsWith('totp_secret')).map((row) => row.value).sort();
    expect(secrets(null)).toEqual(['own', 'platform']);
    expect(secrets('acme')).toEqual(['old', 'operator', 'shared', 'stranger']);
  });

  it('keeps counting a site\'s own rows on that site only, and removes them when the factor is turned off there', async () => {
    const { db, rows } = settings(enrolment(3, 'acme', 'shared'));
    expect(((await db.withTenant('acme', () => AccountSecurityRows.read(db, 'user:3:2fa_enabled'))) as any)?.value).toBe('true');
    expect(await db.withTenant('globex', () => AccountSecurityRows.read(db, 'user:3:2fa_enabled'))).toBeNull();
    await db.withTenant('acme', () => AccountSecurityRows.delete(db, 'user:3:2fa_enabled'));
    expect(rows.map((row) => row.key)).toEqual(['user:3:totp_secret']);
  });

  it('never fills a factor the platform holds with rows from a site', async () => {
    const codes = 'user:3:2fa_recovery_codes';
    const { db, rows } = settings([...enrolment(3, null, 'platform'), { key: codes, value: 'planted', tenant_id: 'acme' }]);
    await db.withTenant('acme', async () => {
      expect(await AccountSecurityRows.read(db, codes)).toBeNull();
      await AccountSecurityRows.write(db, codes, 'own');
      expect(((await AccountSecurityRows.read(db, codes)) as any)?.value).toBe('own');
    });
    expect(rows.find((row) => row.key === codes && row.tenant_id === null)?.value).toBe('own');
  });

  it('keeps the codes of a factor a site holds beside it, and starts a new setup on the platform', async () => {
    const codes = 'user:3:2fa_recovery_codes';
    const { db, rows } = settings([...enrolment(3, 'acme', 'shared'), { key: codes, value: 'old', tenant_id: 'acme' }]);
    await db.withTenant('acme', async () => {
      await AccountSecurityRows.write(db, codes, 'used one');
      await AccountSecurityRows.write(db, 'user:3:totp_secret_pending', 'next');
    });
    expect(rows.find((row) => row.key === codes)).toEqual({ key: codes, value: 'used one', tenant_id: 'acme' });
    expect(rows.find((row) => row.key === 'user:3:totp_secret_pending')?.tenant_id).toBeNull();
  });
});
