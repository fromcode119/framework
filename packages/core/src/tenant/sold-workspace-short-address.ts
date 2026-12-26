import { createHash } from 'crypto';
import { CustomerConsole } from '@core/tenant/customer-console';
import { TenantRecord } from '@core/tenant/tenant-record';
import { WorkspaceSale } from '@core/tenant/workspace-sale';

/**
 * The short addresses (`/r/<code>`, ExtensionShortPaths) of a workspace sold through its seller's
 * customers' console.
 *
 * Such a workspace has no address of its own (`TenantRouteMap`): its people open it on the seller's
 * console, and a link it sends out must not name a host that belongs to the platform rather than to
 * the product they bought. So its short addresses go out on the SELLER's domain, with a key naming the
 * workspace in front of the code: `https://seller.com/r/<key>/<code>`.
 *
 * The key is derived from the workspace id, so it needs no table and names no customer. It is read
 * back only on a host of the site that sold that workspace: anywhere else it names nothing.
 */
export class SoldWorkspaceShortAddress {
  static readonly KEY = /^[a-z0-9]{6}$/;
  private static readonly KEY_SPACE = BigInt(36) ** BigInt(6);

  /** The workspace's key: six lowercase letters and digits, the same every time. */
  static keyOf(workspaceId: string): string {
    const digest = createHash('sha256').update(`sold-workspace-short-address:${workspaceId}`).digest('hex');
    return (BigInt(`0x${digest.slice(0, 16)}`) % SoldWorkspaceShortAddress.KEY_SPACE).toString(36).padStart(6, '0');
  }

  /** `/r` → `/r/<key>`, `/r/abc` → `/r/<key>/abc`: the key goes right after the claimed segment. */
  static withKey(path: string, key: string): string {
    const match = /^\/?([^/?#]+)(.*)$/.exec(String(path ?? '').trim());
    if (!match) return path;
    return `/${match[1]}/${key}${match[2]}`;
  }

  /**
   * The site that sold this workspace, when that site opens its customers on one console of its own —
   * the case where the workspace has no address of its own. Null for every other tenant.
   */
  static async sellerOf(db: unknown, tenants: { resolveById(id: string): Promise<TenantRecord | null>; list(): Promise<TenantRecord[]> }, workspace: TenantRecord | null): Promise<TenantRecord | null> {
    if (!workspace?.isWorkspace) return null;
    const sale = await WorkspaceSale.read(db, workspace.id);
    if (!sale) return null;
    const seller = await tenants.resolveById(sale.sellerSiteId);
    return seller && !seller.isWorkspace && (await CustomerConsole.hostOf(tenants, seller)) ? seller : null;
  }

  /**
   * The workspace a key names on a host of `seller`, or null: only a workspace `seller` sold, and only
   * one — two workspaces sharing a key name neither.
   */
  static async workspaceFor(db: unknown, seller: TenantRecord, key: string, tenants: readonly TenantRecord[]): Promise<TenantRecord | null> {
    if (seller.isWorkspace || !SoldWorkspaceShortAddress.KEY.test(key)) return null;
    const named = tenants.filter((tenant) => tenant.isWorkspace && SoldWorkspaceShortAddress.keyOf(tenant.id) === key);
    if (named.length !== 1) return null;
    const sale = await WorkspaceSale.read(db, named[0].id);
    return sale?.sellerSiteId === seller.id ? named[0] : null;
  }

  /**
   * The key and the api path without it, when `url` is a short address with a key in front of its code
   * (`/api/plugins/<slug>/<segment>/<key>/<rest>`, the segment one `slug` claims); otherwise null.
   */
  static split(url: string, pluginPrefix: string, claims: Readonly<Record<string, string>>): { key: string; url: string } | null {
    const value = String(url ?? '');
    const prefix = `${pluginPrefix.replace(/\/+$/, '')}/`;
    if (!value.startsWith(prefix)) return null;
    const match = /^([^/?#]+)\/([a-z]{1,2})\/([a-z0-9]{6})(\/[^?#]*)?(\?.*)?$/.exec(value.slice(prefix.length));
    if (!match || claims[match[2]] !== match[1]) return null;
    return { key: match[3], url: `${prefix}${match[1]}/${match[2]}${match[4] ?? ''}${match[5] ?? ''}` };
  }
}
