import { createHash, randomBytes } from 'crypto';
import { SystemConstants } from '@fromcode119/core';
import { OAuthAuthorizationCode } from '@api/controllers/oauth/oauth-authorization-code';

/**
 * Authorization codes: one-time and short-lived.
 *
 * Rows in the PLATFORM partition of `_system_meta`, like the keys they turn into, keyed by the
 * SHA-256 of the code — the code itself is never stored. Redeeming DELETES the row, and only the call
 * whose delete removed it wins, so two racing redemptions of one code cannot both get a key (RFC 6749
 * §4.1.2: a code is used once). A code that is never redeemed is refused once it expires, and its
 * row is removed the moment anything presents it.
 */
export class OAuthCodeStore {
  static readonly PREFIX = 'oauth:code:';
  /** Long enough for a browser hop back to the app; OAuth 2.1 recommends well under ten minutes. */
  static readonly TTL_MS = 60_000;

  constructor(private readonly db: any) {}

  static keyFor(code: string): string {
    return `${OAuthCodeStore.PREFIX}${createHash('sha256').update(String(code || '')).digest('hex')}`;
  }

  async issue(code: OAuthAuthorizationCode): Promise<string> {
    const raw = randomBytes(32).toString('base64url');
    await this.db.withPlatformAdmin(() => this.db.insert(SystemConstants.TABLE.META, { key: OAuthCodeStore.keyFor(raw), value: code.serialize() }));
    return raw;
  }

  /** The approval behind `raw`, exactly once; `null` when unknown, already used, or expired. */
  async consume(raw: string): Promise<OAuthAuthorizationCode | null> {
    if (!raw) return null;
    const key = OAuthCodeStore.keyFor(raw);
    const row = await this.db.withPlatformAdmin(() => this.db.findOne(SystemConstants.TABLE.META, { key }));
    if (!row?.value) return null;
    const removed = await this.db.withPlatformAdmin(() => this.db.delete(SystemConstants.TABLE.META, { key }));
    if (!removed) return null;
    const code = OAuthAuthorizationCode.parse(row.value);
    return code && !code.isExpired ? code : null;
  }
}
