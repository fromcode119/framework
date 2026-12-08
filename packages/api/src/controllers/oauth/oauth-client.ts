import { createHash } from 'crypto';
import { OAuthRedirectUri } from '@api/controllers/oauth/oauth-redirect-uri';

/**
 * An app that asked to be let in: the name it CLAIMS and the addresses it may be sent back to.
 *
 * Nobody vouched for the name — registration is open, as RFC 7591 and the MCP authorization spec
 * expect — so the consent page shows it as unverified. `ref` is a short stable fingerprint of name and
 * addresses: the same app registering again gets the same `ref`, which is how a second approval
 * replaces the first instead of leaving two keys behind.
 */
export class OAuthClient {
  static readonly MAX_NAME_LENGTH = 120;
  static readonly MAX_REDIRECT_URIS = 10;

  constructor(readonly name: string, readonly redirectUris: string[]) {}

  /** The canonical serialisation the client id seals and `ref` is taken from. */
  get metadata(): string {
    return Buffer.from(JSON.stringify({ n: this.name, r: this.redirectUris })).toString('base64url');
  }

  /** The whole SHA-256 of the metadata — what the client id's seal is bound to. */
  get fingerprint(): string {
    return createHash('sha256').update(this.metadata).digest('hex');
  }

  /** Short enough to store on every key and show; never used to authenticate anything. */
  get ref(): string {
    return this.fingerprint.slice(0, 16);
  }

  allowsRedirect(presented: string): boolean {
    return this.redirectUris.some((registered) => OAuthRedirectUri.matches(registered, presented));
  }

  static fromMetadata(encoded: string): OAuthClient | null {
    try {
      const data = JSON.parse(Buffer.from(String(encoded || ''), 'base64url').toString('utf8'));
      const name = String(data?.n ?? '');
      const uris = Array.isArray(data?.r) ? data.r.map((u: unknown) => String(u ?? '')) : [];
      if (!name || !uris.length) return null;
      return new OAuthClient(name, uris);
    } catch {
      return null;
    }
  }
}
