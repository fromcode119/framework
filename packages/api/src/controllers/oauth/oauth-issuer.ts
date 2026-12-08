import { ApplicationUrlUtils, OAuthPathConstants } from '@fromcode119/core';
import { McpWirePaths } from '@fromcode119/mcp';
import { ApiConfig } from '@api/config/api-config';
import { ApiUrlUtils } from '@api/utils/url';

/**
 * The authorization server's addresses as seen from ONE request: the issuer is the host the client
 * was given (each site's admin address is its own issuer), and every other address hangs off it.
 *
 * The consent page is an admin page, so it carries the admin's base path when the admin is mounted
 * under one; on a host that serves the admin at its root that path is empty.
 */
export class OAuthIssuer {
  constructor(readonly origin: string) {}

  static of(req: any): OAuthIssuer {
    const { host, proto } = ApiUrlUtils.getRequestHostAndProto(req);
    return new OAuthIssuer(`${proto}://${host}`);
  }

  get authorizationEndpoint(): string {
    return `${this.origin}${ApplicationUrlUtils.readAppBasePathFromEnvironment(ApplicationUrlUtils.ADMIN_APP)}${OAuthPathConstants.AUTHORIZE_PAGE}`;
  }

  get tokenEndpoint(): string {
    return this.api(OAuthPathConstants.API.TOKEN);
  }

  get registrationEndpoint(): string {
    return this.api(OAuthPathConstants.API.REGISTER);
  }

  /** The hosted MCP transport — the resource a client names with RFC 8707 `resource`. */
  get mcpResource(): string {
    return this.api(McpWirePaths.BASE);
  }

  get protectedResourceMetadata(): string {
    return `${this.origin}${OAuthPathConstants.PROTECTED_RESOURCE_METADATA}`;
  }

  private api(path: string): string {
    return `${this.origin}${ApiConfig.getInstance().prefixes.API}${path}`;
  }
}
