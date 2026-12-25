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

  /**
   * One factor's rows all come from one place, never a mix: a row the platform lacks must not be filled from a
   * site, whose administrator could have put recovery codes of their own there. A setup in progress is always
   * the platform's.
   */
  static async read(db: any, key: string): Promise<any | null> {
    if (await AccountSecurityRows.heldBySite(db, key)) return db.findOne(SystemConstants.TABLE.META, { key });
    return AccountSecurityRows.onPlatform(db, key);
  }

  /**
   * Several rows of ONE factor, as `read` gives each, asking the platform once: an account page shows whether the
   * factor is on and how many recovery codes are left every time it opens.
   */
  static async readTogether(db: any, keys: string[]): Promise<Map<string, any>> {
    const flag = AccountSecurityRows.flagOf(keys[0]);
    const every = [...new Set([flag, ...keys])];
    const find = () => db.find(SystemConstants.TABLE.META, { where: { key: { in: every } } });
    const byKey = (rows: any): Map<string, any> => new Map((Array.isArray(rows) ? rows : []).map((row) => [String(row.key), row]));
    const platform = byKey((await db.withPlatformAdmin(find) ?? []).filter((row: any) => (row?.tenant_id ?? null) === null));
    if (platform.has(flag)) return platform;
    const site = byKey(await find());
    return site.has(flag) ? site : platform;
  }

  static async onPlatform(db: any, key: string): Promise<any | null> {
    return db.withPlatformAdmin(async () => AccountSecurityRows.platformRow(db, key));
  }

  /** To the platform; the recovery codes of a factor this site still holds stay beside it. */
  static async write(db: any, key: string, value: string): Promise<void> {
    if (key.endsWith(':2fa_recovery_codes') && (await AccountSecurityRows.heldBySite(db, key))) {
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

  /** Whether the factor `key` belongs to is one only the request's own site holds. */
  private static async heldBySite(db: any, key: string): Promise<boolean> {
    if (key.endsWith(':totp_secret_pending')) return false;
    const flag = AccountSecurityRows.flagOf(key);
    if (await AccountSecurityRows.onPlatform(db, flag)) return false;
    return Boolean(await db.findOne(SystemConstants.TABLE.META, { key: flag }));
  }

  private static flagOf(key: string): string {
    return key.replace(/:[^:]+$/, ':2fa_enabled');
  }

  private static async platformRow(db: any, key: string): Promise<any | null> {
    const rows = await db.find(SystemConstants.TABLE.META, { where: { key } });
    return (Array.isArray(rows) ? rows : []).find((row) => (row?.tenant_id ?? null) === null) ?? null;
  }
}
