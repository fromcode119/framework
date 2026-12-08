import { CoercionUtils } from '@fromcode119/core';
import { OAuthClient } from '@api/controllers/oauth/oauth-client';
import { OAuthError } from '@api/controllers/oauth/oauth-error';
import { OAuthRedirectUri } from '@api/controllers/oauth/oauth-redirect-uri';
import { OAuthErrorCode } from '@api/controllers/oauth/enums/oauth-error-code.enum';
import { IOAuthGrantSigner } from '@api/controllers/oauth/interfaces/oauth-grant-signer.interface';

/**
 * Dynamic client registration (RFC 7591) WITHOUT a table.
 *
 * The client id IS the registration: the app's metadata, sealed by the api's own grant signature. So
 * registering stores nothing, an unauthenticated caller cannot fill a table by registering in a loop,
 * and an id is accepted only if this platform issued it — edit one byte of the name or an address and
 * the seal no longer matches. Access is granted per person and per site by the consent step, never by
 * holding a client id.
 */
export class OAuthClientRegistry {
  static readonly PURPOSE = 'oauth-client';
  /** A client id outlives any one key it is used to obtain; ten years is "until re-registered". */
  private static readonly LIFETIME = '3650d';

  constructor(private readonly signer: IOAuthGrantSigner) {}

  async register(body: Record<string, unknown>): Promise<{ clientId: string; client: OAuthClient }> {
    const name = CoercionUtils.toString(body?.client_name).slice(0, OAuthClient.MAX_NAME_LENGTH);
    if (!name) throw new OAuthError(OAuthErrorCode.INVALID_CLIENT_METADATA, 'client_name is required: it is what the person approving the app is shown.');

    const uris = Array.isArray(body?.redirect_uris) ? body.redirect_uris.map((u: unknown) => CoercionUtils.toString(u)) : [];
    if (!uris.length || uris.length > OAuthClient.MAX_REDIRECT_URIS) {
      throw new OAuthError(OAuthErrorCode.INVALID_REDIRECT_URI, `Between 1 and ${OAuthClient.MAX_REDIRECT_URIS} redirect_uris are required.`);
    }
    const refused = uris.find((uri) => !OAuthRedirectUri.isAcceptable(uri));
    if (refused !== undefined) {
      throw new OAuthError(OAuthErrorCode.INVALID_REDIRECT_URI, `"${refused}" is not accepted: use https, or http on a loopback address (127.0.0.1, [::1]).`);
    }
    const method = CoercionUtils.toString(body?.token_endpoint_auth_method) || 'none';
    if (method !== 'none') {
      throw new OAuthError(OAuthErrorCode.INVALID_CLIENT_METADATA, 'Only public clients are supported (token_endpoint_auth_method "none", with PKCE).');
    }

    const client = new OAuthClient(name, uris);
    const seal = await this.signer.generateGrantToken(
      { userId: OAuthClientRegistry.PURPOSE, purpose: OAuthClientRegistry.PURPOSE, scope: client.fingerprint },
      { expiresIn: OAuthClientRegistry.LIFETIME },
    );
    return { clientId: `${client.metadata}.${seal}`, client };
  }

  /** The client a presented id stands for, or null when this platform did not issue it. */
  async resolve(clientId: string): Promise<OAuthClient | null> {
    const raw = CoercionUtils.toString(clientId);
    const dot = raw.indexOf('.');
    if (dot <= 0) return null;
    const client = OAuthClient.fromMetadata(raw.slice(0, dot));
    if (!client) return null;
    const sealed = await this.signer.verifyGrantToken(raw.slice(dot + 1), { userId: OAuthClientRegistry.PURPOSE, purpose: OAuthClientRegistry.PURPOSE, scope: client.fingerprint });
    return sealed ? client : null;
  }
}
