import { BaseMigration, IDatabaseManager, IMigrationTenantScope, Sql } from '@fromcode119/database';
import { SystemConstants } from '@core/constants/system.constants';
import { AccountSecurityRows } from '@core/security/account-security-rows';

/**
 * Moves a second factor that was turned on from inside a site to the platform, where sign-in on every site reads it.
 *
 * Only for an account the site owns alone: its one membership is that site and it is not the platform
 * administrator. A site's administrator could write these rows, so moving anyone else's would let one site decide
 * who can sign in on the others. An account with a factor on the platform keeps that one.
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
        if (!(await AccountSecondFactorOnPlatformMigration.ownsAlone(db, userId, tenantId))) continue;
        if (await AccountSecurityRows.onPlatform(db, row.key)) continue;
        // The flag last: until it is on the platform, a run that stopped halfway moves the whole set again.
        for (const name of ['totp_secret', '2fa_recovery_codes', '2fa_enabled']) {
          const key = `user:${userId}:${name}`;
          const own = rows.find((candidate) => candidate.key === key);
          if (!own) continue;
          await db.withPlatformAdmin(async () => {
            if (await db.findOne(SystemConstants.TABLE.META, { key })) await db.delete(SystemConstants.TABLE.META, { key });
            await db.insert(SystemConstants.TABLE.META, { key, value: String(own.value) });
          });
          await db.delete(SystemConstants.TABLE.META, { key, tenant_id: tenantId });
        }
      }
    });
  }

  private static async ownsAlone(db: IDatabaseManager, userId: string, tenantId: string): Promise<boolean> {
    const user: any = await db.findOne(SystemConstants.TABLE.USERS, { id: Number(userId) });
    if (!user || user.is_platform_admin === true) return false;
    const memberships: any[] = await db.find(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { where: { user_id: userId } });
    return memberships.length > 0 && memberships.every((membership) => membership.tenant_id === tenantId);
  }
}
