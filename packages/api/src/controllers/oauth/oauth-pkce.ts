import { createHash, timingSafeEqual } from 'crypto';

/**
 * PKCE (RFC 7636), S256 ONLY. A public client has no secret, so the verifier is what proves the app
 * redeeming a code is the one that asked for it; `plain` would hand that proof to anyone who saw the
 * authorization request, which is why OAuth 2.1 drops it and so does this.
 */
export class OAuthPkce {
  static readonly METHOD = 'S256';
  /** RFC 7636 §4.1: 43–128 characters from the unreserved set. */
  private static readonly VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;
  /** A base64url SHA-256 is always 43 characters. */
  private static readonly CHALLENGE = /^[A-Za-z0-9\-_]{43}$/;

  static isChallenge(value: string): boolean {
    return OAuthPkce.CHALLENGE.test(String(value || ''));
  }

  static verify(verifier: string, challenge: string): boolean {
    if (!OAuthPkce.VERIFIER.test(String(verifier || '')) || !OAuthPkce.isChallenge(challenge)) return false;
    const expected = Buffer.from(createHash('sha256').update(verifier).digest('base64url'));
    const actual = Buffer.from(challenge);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  }
}
