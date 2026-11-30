import { SystemConstants } from '@core/constants/system.constants';

/**
 * The stored rows of an account's second factor: whether it is on, its secret and its recovery codes.
 *
 * They belong to the ACCOUNT, and one account signs in on every site it belongs to, so they are written to the
 * platform partition of the settings table. Written from inside a site instead, they landed in that site's
 * partition, and every other site let the same account in with the password alone.
 *
 * Rows an earlier release left in a site, for an account that site does not own alone, stay there and keep
 * counting on that site only: a site's administrator could have written them, so they never reach the others.
 */
export class AccountSecurityRows {
  private static readonly KEYS = /^user:\d+:(2fa_enabled|totp_secret|totp_secret_pending|2fa_recovery_codes)$/;

  static owns(key: string): boolean {
    return AccountSecurityRows.KEYS.test(key);
  }

  /** The platform's row, else the one the request's own site holds. */
  static async read(db: any, key: string): Promise<any | null> {
    return (await AccountSecurityRows.onPlatform(db, key)) ?? (await db.findOne(SystemConstants.TABLE.META, { key })) ?? null;
  }

  static async onPlatform(db: any, key: string): Promise<any | null> {
    return db.withPlatformAdmin(async () => AccountSecurityRows.platformRow(db, key));
  }

  /** To the platform; recovery codes of a factor still held by this site stay beside it. */
  static async write(db: any, key: string, value: string): Promise<void> {
    if (key.endsWith(':2fa_recovery_codes') && !(await AccountSecurityRows.onPlatform(db, key))
      && (await db.findOne(SystemConstants.TABLE.META, { key }))) {
      await db.update(SystemConstants.TABLE.META, { key }, { value });
      return;
    }
    await db.withPlatformAdmin(async () => {
      if (await AccountSecurityRows.platformRow(db, key)) {
        await db.update(SystemConstants.TABLE.META, { key }, { value });
        return;
      }
      await db.insert(SystemConstants.TABLE.META, { key, value });
    });
  }

  /** From the platform and from the request's own site. */
  static async delete(db: any, key: string): Promise<void> {
    await db.withPlatformAdmin(() => db.delete(SystemConstants.TABLE.META, { key }));
    await db.delete(SystemConstants.TABLE.META, { key });
  }

  private static async platformRow(db: any, key: string): Promise<any | null> {
    const rows = await db.find(SystemConstants.TABLE.META, { where: { key } });
    return (Array.isArray(rows) ? rows : []).find((row) => (row?.tenant_id ?? null) === null) ?? null;
  }
}
