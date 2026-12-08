import { CoercionUtils } from '@fromcode119/core';
import { McpTokenClient } from '@api/controllers/mcp/mcp-token-client';
import { McpTokenService } from '@api/controllers/mcp/mcp-token-service';
import { OAuthCodeStore } from '@api/controllers/oauth/oauth-code-store';
import { OAuthError } from '@api/controllers/oauth/oauth-error';
import { OAuthPkce } from '@api/controllers/oauth/oauth-pkce';
import { OAuthErrorCode } from '@api/controllers/oauth/enums/oauth-error-code.enum';

/**
 * The token endpoint (RFC 6749 §4.1.3): an approved code, redeemed once, becomes a site key.
 *
 * The key is an ordinary key from `McpTokenService` — the one token system, with the one lookup,
 * revocation, last-used record and per-request owner check — bound to the site the person approved
 * on, carrying exactly the approved scopes and marked with the app that holds it.
 *
 * Lifetime: the key does NOT expire and there is no refresh token. A key made by hand in Settings
 * does not expire either, and this one is revoked the same way, from Connected apps; the owner's
 * membership of the site is checked on every request (`ApiKeyOwnerAccess`), so removing the person
 * ends the app's access at once. Approving the same app again replaces its previous key.
 */
export class OAuthTokenExchange {
  constructor(private readonly codes: OAuthCodeStore, private readonly tokens: McpTokenService) {}

  async exchange(body: Record<string, unknown>): Promise<{ access_token: string; token_type: string; scope: string }> {
    if (CoercionUtils.toString(body?.grant_type) !== 'authorization_code') {
      throw new OAuthError(OAuthErrorCode.UNSUPPORTED_GRANT_TYPE, 'Only grant_type=authorization_code is supported.');
    }
    // Consumed BEFORE any other check: a code is spent by being presented, so a wrong verifier
    // cannot be retried against the same code.
    const code = await this.codes.consume(CoercionUtils.toString(body?.code));
    if (!code) throw new OAuthError(OAuthErrorCode.INVALID_GRANT, 'The code is unknown, expired or already used.');
    if (CoercionUtils.toString(body?.client_id) !== code.clientId) {
      throw new OAuthError(OAuthErrorCode.INVALID_GRANT, 'The code was issued to another app.');
    }
    if (CoercionUtils.toString(body?.redirect_uri) !== code.redirectUri) {
      throw new OAuthError(OAuthErrorCode.INVALID_GRANT, 'redirect_uri differs from the authorization request.');
    }
    if (!OAuthPkce.verify(CoercionUtils.toString(body?.code_verifier), code.codeChallenge)) {
      throw new OAuthError(OAuthErrorCode.INVALID_GRANT, 'The PKCE code_verifier does not match.');
    }
    const resource = CoercionUtils.toString(body?.resource);
    if (resource && resource !== code.resource) {
      throw new OAuthError(OAuthErrorCode.INVALID_TARGET, 'resource differs from the one approved.');
    }

    await this.tokens.revokeClientKeys(code.clientRef, code.userId, code.tenantId);
    const { rawKey } = await this.tokens.issue(code.userId, code.clientName, code.scopes, null, code.tenantId, new McpTokenClient(code.clientName, code.clientRef));
    return { access_token: rawKey, token_type: 'Bearer', scope: code.scopes.join(' ') };
  }
}
