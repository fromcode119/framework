import { createHash } from 'crypto';
import { SsoIdentity } from '@api/controllers/auth/sso/sso-identity';
import { SsoOauthState } from '@api/controllers/auth/sso/sso-oauth-state';

/**
 * Who a provider said signed in, kept in a cookie while the page asks for the address that provider did not
 * give. Only the provider's answer makes one: the cookie is sealed by a signed grant whose scope is a hash of
 * every field plus the site, so nobody can write another person's provider ID into it.
 */
export class SsoEmailTicket {
  static readonly PURPOSE = 'sso-email';
  static readonly TTL_SECONDS = 30 * 60;

  constructor(
    readonly provider: string,
    readonly providerUserId: string,
    readonly firstName: string | null,
    readonly lastName: string | null,
    /** The business name a sign-up typed before choosing the provider; '' for a sign-in. */
    readonly workspaceName: string,
  ) {}

  static of(provider: string, identity: SsoIdentity, workspaceName: string): SsoEmailTicket {
    return new SsoEmailTicket(provider, identity.providerUserId, identity.firstName, identity.lastName, SsoOauthState.cleanName(workspaceName));
  }

  scope(tenantId: string | null): string {
    return createHash('sha256')
      .update(JSON.stringify([this.provider, this.providerUserId, this.firstName, this.lastName, this.workspaceName, tenantId ?? '']))
      .digest('base64url');
  }

  serialize(grant: string): string {
    return Buffer.from(JSON.stringify({ p: this.provider, i: this.providerUserId, f: this.firstName, l: this.lastName, w: this.workspaceName, g: grant })).toString('base64url');
  }

  /** The ticket and its grant from a cookie, or null when the cookie is absent or malformed. */
  static parse(raw: unknown): { ticket: SsoEmailTicket; grant: string } | null {
    try {
      const data = JSON.parse(Buffer.from(String(raw || ''), 'base64url').toString('utf8'));
      if (!data?.p || !data?.i || !data?.g) return null;
      const text = (value: unknown): string | null => String(value ?? '') || null;
      return { ticket: new SsoEmailTicket(String(data.p), String(data.i), text(data.f), text(data.l), SsoOauthState.cleanName(data.w)), grant: String(data.g) };
    } catch {
      return null;
    }
  }
}
