import type { IDatabaseManager } from '@fromcode119/database';
import { SystemConstants } from '@fromcode119/core';

/**
 * Whether an account proved its email, and the hand confirmation for a person whose confirmation email
 * never arrived. The row belongs to the ACCOUNT — one account signs in on every site — so it is the
 * platform's (`tenant_id IS NULL`), the one the sign-up and sign-in chain writes and reads, whatever site
 * the administrator stands in. A site's own row would be read by that site alone.
 */
export class AccountEmailConfirmation {
  constructor(private readonly db: IDatabaseManager) {}

  /** The same key the sign-up and sign-in chain uses. */
  static key(userId: number): string {
    return `user:${userId}:email_verified`;
  }

  /** No row: nothing was ever asked of the account (one an operator made), so it signs in. */
  async isConfirmed(userId: number): Promise<boolean> {
    const row = await this.platformRow(AccountEmailConfirmation.key(userId));
    return !row || String(row.value || '').trim().toLowerCase() === 'true';
  }

  /** The workspace a sign-up still owes the account is then made at its next sign-in. */
  async confirm(userId: number): Promise<void> {
    const key = AccountEmailConfirmation.key(userId);
    const existing = await this.platformRow(key);
    await this.db.withPlatformAdmin(async () => {
      if (existing) await this.db.update(SystemConstants.TABLE.META, { key }, { value: 'true', updatedAt: new Date() });
      else await this.db.insert(SystemConstants.TABLE.META, { key, value: 'true', updatedAt: new Date() });
    });
  }

  private async platformRow(key: string): Promise<any | null> {
    const rows = await this.db.withPlatformAdmin(() => this.db.find(SystemConstants.TABLE.META, { where: { key } }));
    return (Array.isArray(rows) ? rows : []).find((row: any) => (row?.tenant_id ?? null) === null) ?? null;
  }
}
