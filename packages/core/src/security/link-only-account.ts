import { createHash } from 'crypto';
import { SystemConstants } from '@core/constants/system.constants';

/**
 * An account whose owner has never chosen a password: a plugin created it from an email address alone.
 *
 * Such an account holds a random password nobody knows, and the mark kept here is the fingerprint of that
 * stored value. The account is link-only exactly while its password is still that one, so every way of setting
 * a password (reset, change, an administrator) ends it without having to know about this mark. An account
 * with no mark counts as having a password: what is unknown is never signed in by a link alone.
 */
export class LinkOnlyAccount {
  static key(userId: number): string {
    return `user:${userId}:link_only`;
  }

  static async mark(db: any, userId: unknown, storedPassword: string): Promise<void> {
    const key = LinkOnlyAccount.key(Number(userId));
    await db.withPlatformAdmin(() => db.insert(SystemConstants.TABLE.META, { key, value: LinkOnlyAccount.fingerprint(storedPassword) }));
  }

  static async is(db: any, user: { id?: unknown; password?: unknown } | null | undefined): Promise<boolean> {
    const id = Number(user?.id);
    const password = String(user?.password ?? '');
    if (!id || !password) return false;
    const rows = await db.withPlatformAdmin(() => db.find(SystemConstants.TABLE.META, { where: { key: LinkOnlyAccount.key(id) } }));
    // Only the platform's own row counts: one written inside a site could come from that site's administrator.
    const mark = (Array.isArray(rows) ? rows : []).find((row: any) => (row?.tenant_id ?? row?.tenantId ?? null) === null);
    return Boolean(mark?.value) && String(mark.value) === LinkOnlyAccount.fingerprint(password);
  }

  private static fingerprint(storedPassword: string): string {
    return createHash('sha256').update(storedPassword).digest('hex');
  }
}
