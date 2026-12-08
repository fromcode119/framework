import { CoercionUtils, TenantMode } from '@fromcode119/core';
import { McpTokenView } from '@api/controllers/mcp/mcp-token-view';
import { OAuthAuthorizationCode } from '@api/controllers/oauth/oauth-authorization-code';
import { OAuthAuthorizationRequest } from '@api/controllers/oauth/oauth-authorization-request';
import { OAuthClientRegistry } from '@api/controllers/oauth/oauth-client-registry';
import { OAuthCodeStore } from '@api/controllers/oauth/oauth-code-store';
import { OAuthError } from '@api/controllers/oauth/oauth-error';
import { OAuthIssuer } from '@api/controllers/oauth/oauth-issuer';
import { OAuthRedirectUri } from '@api/controllers/oauth/oauth-redirect-uri';
import { OAuthScopeCatalog } from '@api/controllers/oauth/oauth-scope-catalog';
import { OAuthTokenExchange } from '@api/controllers/oauth/oauth-token-exchange';
import { OAuthErrorCode } from '@api/controllers/oauth/enums/oauth-error-code.enum';

/**
 * The authorization server's four calls.
 *
 * `describe` and `decide` are the consent page's: they need the person's admin SESSION, and `decide`
 * is a cookie-authenticated POST, so it stays under CSRF protection. `register` and `token` are the
 * app's own: no cookie, no session — the client id's seal and the PKCE verifier are what they check.
 * The app never sees the session; it gets one site key, for what the person approved, on the site
 * they approved it on.
 */
export class OAuthController {
  constructor(
    private readonly clients: OAuthClientRegistry,
    private readonly scopes: OAuthScopeCatalog,
    private readonly codes: OAuthCodeStore,
    private readonly exchange: OAuthTokenExchange,
    private readonly memberships: { isPlatformAdminAccount(userId: string): Promise<boolean> },
    private readonly tenants: { get(id: string): Promise<{ primaryHost: string; slug: string } | null> },
  ) {}

  async register(req: any, res: any): Promise<void> {
    await this.answer(res, async () => {
      const { clientId, client } = await this.clients.register(req?.body ?? {});
      res.status(201).json({
        client_id: clientId,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: client.name,
        redirect_uris: client.redirectUris,
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code'],
        response_types: ['code'],
      });
    });
  }

  /** What the consent page shows: the app (unverified), the site, the account, and each scope. */
  async describe(req: any, res: any): Promise<void> {
    await this.answer(res, async () => {
      const request = await this.request(req, req?.query ?? {});
      const site = await this.site(req);
      res.json({
        client: { name: request.client.name, verified: false, returnHost: new URL(request.redirectUri).host },
        site,
        account: CoercionUtils.toString(req?.user?.email),
        scopes: request.scopes.map((scope) => this.scopes.describe(scope)),
      });
    });
  }

  /** The person's Allow or Deny; answers with where to send the browser. */
  async decide(req: any, res: any): Promise<void> {
    await this.answer(res, async () => {
      const body = req?.body ?? {};
      const request = await this.request(req, body);
      const issuer = OAuthIssuer.of(req).origin;
      if (CoercionUtils.toString(body.decision) !== 'allow') {
        res.json({ redirectTo: OAuthRedirectUri.withParams(request.redirectUri, { error: String(OAuthErrorCode.ACCESS_DENIED.value), state: request.state, iss: issuer }) });
        return;
      }
      const site = await this.site(req);
      if (TenantMode.isEnabled() && !site) {
        throw new OAuthError(OAuthErrorCode.INVALID_REQUEST, 'No site is selected. Open this page from the site\'s own address.', 409);
      }
      const code = await this.codes.issue(new OAuthAuthorizationCode(
        Number(req.user.id), site?.id ?? null, request.clientId, request.client.name, request.client.ref,
        request.redirectUri, request.codeChallenge, request.scopes, request.resource, Date.now() + OAuthCodeStore.TTL_MS,
      ));
      res.json({ redirectTo: OAuthRedirectUri.withParams(request.redirectUri, { code, state: request.state, iss: issuer }) });
    });
  }

  async token(req: any, res: any): Promise<void> {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    await this.answer(res, async () => {
      res.json(await this.exchange.exchange(req?.body ?? {}));
    });
  }

  private request(req: any, params: Record<string, unknown>): Promise<OAuthAuthorizationRequest> {
    return OAuthAuthorizationRequest.parse(params, this.clients, this.scopes, OAuthIssuer.of(req).origin, req);
  }

  /** The site the signed-in session is in — the one the key will be bound to. */
  private async site(req: any): Promise<{ id: string; host: string } | null> {
    if (!TenantMode.isEnabled()) return null;
    const view = await McpTokenView.for(req, this.memberships);
    const tenant = view.tenantId ? await this.tenants.get(view.tenantId) : null;
    return view.tenantId && tenant ? { id: view.tenantId, host: tenant.primaryHost || tenant.slug } : null;
  }

  private async answer(res: any, work: () => Promise<void>): Promise<void> {
    try {
      await work();
    } catch (error) {
      if (error instanceof OAuthError) {
        res.status(error.status).json(error.toJSON());
        return;
      }
      console.error('[OAuthController] Unexpected failure:', error);
      res.status(500).json({ error: 'server_error', error_description: 'The authorization server failed.' });
    }
  }
}
