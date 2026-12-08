import { ApiVersionUtils } from '@fromcode119/core';
import { McpWirePaths } from '@fromcode119/mcp';

/**
 * Where the MCP surface is mounted, and whether a request is headed there.
 *
 * The path lives here rather than as a literal in each caller, so the router and the CSRF exemption
 * cannot drift apart — a mismatch would silently reinstate CSRF on a token-only route.
 */
export class McpRouteUtils {
  static readonly BASE_PATH = McpWirePaths.BASE;

  /** `GET /mcp/sites` — the one token route an all-sites token may call before naming a site. */
  static isSitesPath(pathname: string): boolean {
    const path = String(pathname || '').replace(/\/+$/, '');
    return path === McpWirePaths.SITES || path.endsWith(McpWirePaths.SITES);
  }

  /**
   * The routes that accept an API key and nothing else — the hosted transport, tool listing, tool calls
   * and the site list — at their REAL mount, `/api[/vN]`, and no other path. Decisions that grant
   * something hang on this exact list: an app key's reach, reading a bearer as a key, the CSRF
   * exemption. The token-management routes under the same `/mcp` prefix are session-only admin routes
   * and are deliberately NOT here: a key must not mint keys, and a browser post to them needs CSRF.
   */
  static isTokenRoute(pathname: string): boolean {
    const base = ApiVersionUtils.API_BASE_PATH;
    const raw = String(pathname || '').replace(/\/+$/, '');
    if (!raw.startsWith(`${base}/`)) return false;
    const path = raw.slice(base.length).replace(/^\/v\d+(?=\/)/, '');
    return [McpWirePaths.BASE, McpWirePaths.TOOLS, McpWirePaths.TOOLS_CALL, McpWirePaths.SITES].includes(path);
  }
}
