import { GatewayTarget } from '@core/tenant/gateway-target';
import { TenantHostPlugins } from '@core/tenant/tenant-host-plugins';

/** One host the gateway knows, and the app it belongs to. */
export class TenantRoute {
  /**
   * @param consolePath where this host also answers with its tenant's console (`/admin`), `''` for
   *   nowhere. Only a storefront host carries one: an admin host IS the console already.
   * @param redirectHost the host every request on this one is sent to instead, `''` to serve it.
   * @param rootPlugin the slug of the one extension this host answers at its root, `''` for none. Only an
   *   api host carries one: the gateway puts `/api/plugins/<slug>` in front of the request path.
   * @param shortPathsOnly this host answers only the short addresses extensions claim (`/r/<code>`) and
   *   nothing else. The own host of a workspace opened on its seller's customers' console: its console
   *   lives there, but links it already sent out on this host must keep working.
   * @param publicAddress where the site on this host is shown instead (`example.com/de`), `''` for here.
   */
  constructor(readonly host: string, readonly target: GatewayTarget, readonly tenantId: string | null, readonly consolePath = '', readonly redirectHost = '', readonly rootPlugin = '', readonly shortPathsOnly = false, readonly publicAddress = '') {}

  toJSON(): Record<string, unknown> {
    return { host: this.host, target: this.target.value, tenantId: this.tenantId, consolePath: this.consolePath, redirectHost: this.redirectHost, rootPlugin: this.rootPlugin, shortPathsOnly: this.shortPathsOnly, publicAddress: this.publicAddress };
  }

  static from(raw: unknown): TenantRoute | null {
    const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const host = String(input.host ?? '').trim().toLowerCase();
    const target = GatewayTarget.parse(input.target);
    if (!host || !target) return null;
    const consolePath = target === GatewayTarget.FRONTEND ? String(input.consolePath ?? '').trim() : '';
    const redirectHost = String(input.redirectHost ?? '').trim().toLowerCase();
    const rootPlugin = target === GatewayTarget.API && TenantHostPlugins.isSlug(input.rootPlugin) ? String(input.rootPlugin).trim() : '';
    return new TenantRoute(host, target, input.tenantId ? String(input.tenantId) : null, consolePath, redirectHost === host ? '' : redirectHost, rootPlugin, target === GatewayTarget.API && input.shortPathsOnly === true, target === GatewayTarget.FRONTEND ? String(input.publicAddress ?? '').trim().toLowerCase() : '');
  }

  /**
   * The request path with this host's console path removed, or null when the request is not for the
   * console. `/admin` and `/admin/x` are the console; `/administrator` is not.
   */
  consoleRequestPath(pathname: string): string | null {
    const mount = this.consolePath;
    if (!mount) return null;
    if (pathname === mount) return '/';
    if (pathname.startsWith(`${mount}/`) || pathname.startsWith(`${mount}?`)) return pathname.slice(mount.length).replace(/^\?/, '/?');
    return null;
  }
}
