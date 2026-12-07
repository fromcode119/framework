import { createPrivateKey } from 'crypto';
import * as jwt from 'jsonwebtoken';

/**
 * Apple's client secret for the website redirect sign-in. Apple issues no fixed secret: the site signs
 * a short-lived ES256 token with the private key it downloaded (the `.p8` file), naming its team, the
 * key and the Services ID. A fresh one is made for every code exchange.
 *
 * The key is accepted as pasted: a single-line password field drops the `.p8` file's line breaks, so the
 * base64 body is taken out of whatever arrives and wrapped into a PEM again.
 */
export class AppleClientSecret {
  static readonly AUDIENCE = 'https://appleid.apple.com';
  private static readonly LIFETIME_SECONDS = 5 * 60;

  constructor(
    private readonly teamId: string,
    private readonly keyId: string,
    private readonly servicesId: string,
    private readonly privateKey: string,
  ) {}

  /** Whether every part is there and the key reads as an EC private key. */
  get usable(): boolean {
    if (!this.teamId || !this.keyId || !this.servicesId) return false;
    try {
      return createPrivateKey(AppleClientSecret.pem(this.privateKey)).asymmetricKeyType === 'ec';
    } catch {
      return false;
    }
  }

  sign(now: number = Date.now()): string {
    const issuedAt = Math.floor(now / 1000);
    return jwt.sign(
      { iss: this.teamId, iat: issuedAt, exp: issuedAt + AppleClientSecret.LIFETIME_SECONDS, aud: AppleClientSecret.AUDIENCE, sub: this.servicesId },
      AppleClientSecret.pem(this.privateKey),
      { algorithm: 'ES256', keyid: this.keyId },
    );
  }

  /** The key as a PEM, whatever happened to its line breaks on the way into the form. */
  static pem(raw: string): string {
    const body = String(raw || '')
      .replace(/-----(BEGIN|END) [A-Z ]*PRIVATE KEY-----/g, '')
      .replace(/[^A-Za-z0-9+/=]/g, '');
    if (!body) return '';
    const lines = body.match(/.{1,64}/g) ?? [];
    return `-----BEGIN PRIVATE KEY-----\n${lines.join('\n')}\n-----END PRIVATE KEY-----\n`;
  }
}
