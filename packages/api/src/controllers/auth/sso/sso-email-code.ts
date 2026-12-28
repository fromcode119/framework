import { randomInt } from 'crypto';
import { AccountSecurityRows, SystemConstants } from '@fromcode119/core';
import { AuthErrorCode } from '@api/controllers/auth/enums/auth-error-code.enum';

/**
 * The six digits sent to an address somebody typed after a provider that gave none. Whoever types them back
 * reads that mailbox, so the address is proved as well as if the provider had vouched for it.
 *
 * One code at a time per person at the provider, in the platform partition beside their link
 * (`SsoAccountLink`), kept as a hash. It ends after ten minutes or a few wrong tries.
 */
export class SsoEmailCode {
  static readonly TTL_MINUTES = 10;
  static readonly MAX_TRIES = 5;
  private readonly key: string;

  constructor(
    private readonly db: any,
    private readonly auth: { hashPassword(value: string): Promise<string>; comparePassword(value: string, hash: string): Promise<boolean> },
    linkKey: string,
  ) {
    this.key = `${linkKey}:email_code`;
  }

  /** A new code for `email`; the one before it stops working. */
  async issue(email: string): Promise<string> {
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = Date.now() + SsoEmailCode.TTL_MINUTES * 60 * 1000;
    await AccountSecurityRows.write(this.db, this.key, JSON.stringify({ email, hash: await this.auth.hashPassword(code), expiresAt, tries: 0 }));
    return code;
  }

  /** The address the code was sent to, or why it does not count. */
  async redeem(code: string): Promise<{ email: string } | AuthErrorCode> {
    const stored = String((await AccountSecurityRows.onPlatform(this.db, this.key))?.value || '');
    const held = stored ? JSON.parse(stored) : null;
    if (!held || Number(held.expiresAt) < Date.now() || Number(held.tries) >= SsoEmailCode.MAX_TRIES) return AuthErrorCode.CODE_EXPIRED;
    // Counted before the code is looked at, and only over the count just read: tries sent together count each.
    const counted = await this.db.withPlatformAdmin(() => this.db.update(
      SystemConstants.TABLE.META, { key: this.key, value: stored }, { value: JSON.stringify({ ...held, tries: Number(held.tries) + 1 }) },
    ));
    if (!counted || !(await this.auth.comparePassword(code, String(held.hash)))) return AuthErrorCode.CODE_INVALID;
    return { email: String(held.email) };
  }

  async forget(): Promise<void> {
    await AccountSecurityRows.delete(this.db, this.key);
  }
}
