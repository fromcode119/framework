import { OAuthIssuer } from '@api/controllers/oauth/oauth-issuer';
import { OAuthPkce } from '@api/controllers/oauth/oauth-pkce';
import { OAuthScopeCatalog } from '@api/controllers/oauth/oauth-scope-catalog';

/**
 * The discovery documents: RFC 8414 (this host's authorization server) and RFC 9728 (which server
 * protects the MCP transport), the two an MCP client reads before it starts a sign-in.
 */
export class OAuthMetadataController {
  constructor(private readonly scopes: OAuthScopeCatalog) {}

  authorizationServer(req: any, res: any): void {
    const issuer = OAuthIssuer.of(req);
    res.json({
      issuer: issuer.origin,
      authorization_endpoint: issuer.authorizationEndpoint,
      token_endpoint: issuer.tokenEndpoint,
      registration_endpoint: issuer.registrationEndpoint,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      code_challenge_methods_supported: [OAuthPkce.METHOD],
      token_endpoint_auth_methods_supported: ['none'],
      scopes_supported: this.scopes.supported(req),
      authorization_response_iss_parameter_supported: true,
    });
  }

  protectedResource(req: any, res: any): void {
    const issuer = OAuthIssuer.of(req);
    res.json({
      resource: issuer.mcpResource,
      authorization_servers: [issuer.origin],
      scopes_supported: this.scopes.supported(req),
      bearer_methods_supported: ['header'],
    });
  }
}
