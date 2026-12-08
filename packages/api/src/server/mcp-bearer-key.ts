import { McpRouteUtils } from '@api/utils/mcp-route-utils';
import { ApiKeyTenantResolver } from '@api/services/request/api-key-tenant-resolver';

/**
 * An MCP client sends the key it got from the authorization server as `Authorization: Bearer <key>`
 * (the MCP authorization spec, RFC 6750). Every layer here — the site resolution, the key check —
 * reads a key from `x-api-key`, so on the MCP surface only, a bearer value shaped like one of our keys
 * is moved there before either runs. Nowhere else: an extension's route may take an opaque bearer
 * token of its own, and that is its route's to check. A JWT never matches, so a session bearer is
 * untouched.
 */
export class McpBearerKey {
  private static readonly KEY = /^Bearer\s+([a-f0-9]{64})$/i;

  static middleware() {
    return (req: any, _res: any, next: any) => {
      const match = McpBearerKey.KEY.exec(String(req?.headers?.authorization || '').trim());
      if (match && !ApiKeyTenantResolver.hasKey(req) && McpRouteUtils.isTokenRoute(String(req.path || ''))) {
        req.headers[ApiKeyTenantResolver.KEY_HEADER] = match[1];
        delete req.headers.authorization;
      }
      next();
    };
  }
}
