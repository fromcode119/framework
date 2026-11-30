import { BaseMigration, IDatabaseManager, IMigrationTenantScope, Sql } from '@fromcode119/database';
import { SystemConstants } from '@core/constants/system.constants';
import { AccountSecurityRows } from '@core/security/account-security-rows';

/**
 * Moves a second factor that was turned on from inside a site to the platform, where sign-in on every site reads it.
 *
 * An account with a factor in the platform partition keeps that one. Of several sites, the first one's is moved:
 * the enabled flag, the secret and the recovery codes of one enrolment belong together.
 */
export class AccountSecondFactorOnPlatformMigration extends BaseMigration {
  readonly version = 78;
  readonly name = 'Account second factor on the platform';
  /** Rows move to the partition the running release already reads first. */
  readonly rollingSafe = true;

  private static readonly ENABLED = /^user:(\d+):2fa_enabled$/;

  async up(db: IDatabaseManager, _sql: typeof Sql, tenants: IMigrationTenantScope): Promise<void> {
    await tenants.forEachTenant(async (tenantId) => {
      if (!tenantId) return;
      const rows: any[] = await db.find(SystemConstants.TABLE.META, { where: { tenant_id: tenantId }, limit: 100000 });
      for (const row of rows ?? []) {
        const userId = AccountSecondFactorOnPlatformMigration.ENABLED.exec(String(row.key))?.[1];
        if (!userId || row.value !== 'true') continue;
        if (await AccountSecurityRows.read(db, row.key)) continue;
        // The flag last: until it is on the platform, a run that stopped halfway moves the whole set again.
        for (const name of ['totp_secret', '2fa_recovery_codes', '2fa_enabled']) {
          const key = `user:${userId}:${name}`;
          const own = rows.find((candidate) => candidate.key === key);
          if (!own) continue;
          await AccountSecurityRows.write(db, key, String(own.value));
          await db.delete(SystemConstants.TABLE.META, { key, tenant_id: tenantId });
        }
      }
    });
  }
}
