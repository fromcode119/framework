import { CoercionUtils } from '@fromcode119/core';

/**
 * What an approval promised, held between the consent page and the app redeeming the code: who
 * approved, on which site, for which app, back to which address, under which PKCE challenge, for
 * which scopes. The exchange repeats every one of these checks against what the app then presents.
 */
export class OAuthAuthorizationCode {
  constructor(
    readonly userId: number,
    readonly tenantId: string | null,
    readonly clientId: string,
    readonly clientName: string,
    readonly clientRef: string,
    readonly redirectUri: string,
    readonly codeChallenge: string,
    readonly scopes: string[],
    readonly resource: string,
    readonly expiresAt: number,
  ) {}

  get isExpired(): boolean {
    return Date.now() > this.expiresAt;
  }

  serialize(): string {
    return JSON.stringify({
      userId: this.userId, tenantId: this.tenantId, clientId: this.clientId, clientName: this.clientName, clientRef: this.clientRef,
      redirectUri: this.redirectUri, codeChallenge: this.codeChallenge, scopes: this.scopes, resource: this.resource, expiresAt: this.expiresAt,
    });
  }

  static parse(raw: unknown): OAuthAuthorizationCode | null {
    try {
      const d = JSON.parse(String(raw ?? ''));
      const userId = Number(d?.userId || 0);
      if (!userId || !d?.clientId || !d?.redirectUri || !d?.codeChallenge || !Array.isArray(d?.scopes)) return null;
      return new OAuthAuthorizationCode(
        userId, CoercionUtils.toString(d.tenantId) || null, String(d.clientId), String(d.clientName || ''), String(d.clientRef || ''),
        String(d.redirectUri), String(d.codeChallenge), d.scopes.map((s: unknown) => String(s)), String(d.resource || ''), Number(d.expiresAt || 0),
      );
    } catch {
      return null;
    }
  }
}
