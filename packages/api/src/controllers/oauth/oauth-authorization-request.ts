import { CoercionUtils } from '@fromcode119/core';
import { OAuthClient } from '@api/controllers/oauth/oauth-client';
import { OAuthClientRegistry } from '@api/controllers/oauth/oauth-client-registry';
import { OAuthError } from '@api/controllers/oauth/oauth-error';
import { OAuthPkce } from '@api/controllers/oauth/oauth-pkce';
import { OAuthScopeCatalog } from '@api/controllers/oauth/oauth-scope-catalog';
import { OAuthErrorCode } from '@api/controllers/oauth/enums/oauth-error-code.enum';

/**
 * One authorization request (RFC 6749 §4.1.1 with PKCE and RFC 8707 `resource`), checked in full
 * before the person is asked anything — and checked AGAIN, from the same parameters, when they press
 * Allow, so the decision can never be applied to a request that was not the one shown.
 *
 * The client and its redirect address are checked FIRST and an error there is never sent to the
 * redirect address: until both are known good, sending the browser anywhere would be an open redirect.
 */
export class OAuthAuthorizationRequest {
  private constructor(
    readonly clientId: string,
    readonly client: OAuthClient,
    readonly redirectUri: string,
    readonly state: string,
    readonly codeChallenge: string,
    readonly scopes: string[],
    readonly resource: string,
  ) {}

  static async parse(params: Record<string, unknown>, clients: OAuthClientRegistry, scopes: OAuthScopeCatalog, issuer: string, req: unknown): Promise<OAuthAuthorizationRequest> {
    const clientId = CoercionUtils.toString(params?.client_id);
    const client = clientId ? await clients.resolve(clientId) : null;
    if (!client) throw new OAuthError(OAuthErrorCode.INVALID_CLIENT, 'This app is not registered here. It must register again (dynamic client registration).');
    const redirectUri = CoercionUtils.toString(params?.redirect_uri);
    if (!redirectUri || !client.allowsRedirect(redirectUri)) {
      throw new OAuthError(OAuthErrorCode.INVALID_REQUEST, 'The return address does not match one the app registered.');
    }

    if (CoercionUtils.toString(params?.response_type) !== 'code') {
      throw new OAuthError(OAuthErrorCode.UNSUPPORTED_RESPONSE_TYPE, 'Only response_type=code is supported.');
    }
    const codeChallenge = CoercionUtils.toString(params?.code_challenge);
    if (CoercionUtils.toString(params?.code_challenge_method) !== OAuthPkce.METHOD || !OAuthPkce.isChallenge(codeChallenge)) {
      throw new OAuthError(OAuthErrorCode.INVALID_REQUEST, 'PKCE is required: code_challenge with code_challenge_method=S256.');
    }
    const resource = CoercionUtils.toString(params?.resource);
    if (resource && !OAuthAuthorizationRequest.isOwnResource(resource, issuer)) {
      throw new OAuthError(OAuthErrorCode.INVALID_TARGET, 'The requested resource is not on this site.');
    }
    return new OAuthAuthorizationRequest(
      clientId, client, redirectUri, CoercionUtils.toString(params?.state), codeChallenge,
      scopes.parse(CoercionUtils.toString(params?.scope), req), resource,
    );
  }

  /** RFC 8707: a resource indicator is an absolute URI; this server issues keys only for its own origin. */
  static isOwnResource(resource: string, issuer: string): boolean {
    try {
      const url = new URL(resource);
      return !url.hash && `${url.protocol}//${url.host}` === new URL(issuer).origin;
    } catch {
      return false;
    }
  }
}
