import { createHash } from 'crypto';
import { AccountSecurityRows, SystemConstants } from '@fromcode119/core';

/**
 * Which account a provider's own user ID signs in to, for a provider that does not vouch for addresses.
 *
 * The rows are read from the platform partition only: a site's administrator can write rows of their own
 * site, and one written there must never name somebody else's account. The ID is kept as a hash.
 */
export class SsoAccountLink {
  private constructor(readonly key: string) {}

  static of(provider: string, providerUserId: string): SsoAccountLink {
    return new SsoAccountLink(`sso:${provider}:${createHash('sha256').update(providerUserId).digest('hex')}`);
  }

  /** Holds the link an account is waiting to have confirmed, until the emailed link is opened. */
  static pendingKey(userId: number | string): string {
    return `user:${userId}:sso_link_pending`;
  }

  async userId(db: any): Promise<number> {
    return Number((await AccountSecurityRows.onPlatform(db, this.key))?.value || 0);
  }

  async isPendingFor(db: any, userId: number | string): Promise<boolean> {
    return (await SsoAccountLink.pendingOf(db, userId)) === this.key;
  }

  /** The key of the link this account waits to have confirmed; '' for none. */
  static async pendingOf(db: any, userId: number | string): Promise<string> {
    return String((await AccountSecurityRows.onPlatform(db, SsoAccountLink.pendingKey(userId)))?.value || '').trim();
  }
}
