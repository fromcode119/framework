import { ApiVersionUtils } from '@core/api-version';
import { StorageConstants } from '@core/constants/storage.constants';
import { CoercionUtils } from '@core/utils/coercion-utils';
import { RequestSurfaceUtils } from '@core/utils/request-surface-utils';

/**
 * Where a site is shown when it lives under a path of another site: `example.com/de`.
 *
 * Everything behind the gateway tells sites apart by host. Only the gateway knows both: it takes the path off
 * a request, hands it on under the site's own host, and puts the path back on what it answers. A site that has
 * no host of its own goes by a name inside the platform instead ({@link innerHostOf}), which nobody outside
 * can open.
 */
export class SitePublicAddress {
  private static readonly ADDRESS = /^((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(\/[a-z0-9][a-z0-9-]{0,62})$/;

  /** `.internal` is set aside for private use: no such name is ever public, so none can be somebody's. */
  private static readonly INNER_DOMAIN = '.site.internal';

  private constructor(readonly host: string, readonly path: string) {}

  /** The name a site without a host of its own goes by between the gateway and the apps. */
  static innerHostOf(slug: string): string {
    return `${CoercionUtils.toKey(slug)}${SitePublicAddress.INNER_DOMAIN}`;
  }

  static isInnerHost(host: string): boolean {
    return CoercionUtils.toKey(host).endsWith(SitePublicAddress.INNER_DOMAIN);
  }

  /** The stored address, or null for none (or for a value nothing could be served at). */
  static read(value: unknown): SitePublicAddress | null {
    const match = SitePublicAddress.ADDRESS.exec(CoercionUtils.toKey(value));
    return match ? new SitePublicAddress(match[1], match[2]) : null;
  }

  /** What the operator typed, normalised; '' for none. Refuses an address that could not be served. */
  static validated(value: unknown): string {
    const raw = CoercionUtils.toKey(value).replace(/^https?:\/\//, '').replace(/\/+$/, '');
    if (!raw) return '';
    const address = SitePublicAddress.read(raw);
    if (!address) throw new Error(`Public address "${raw}" must be another site's domain and one path of lowercase letters, digits and dashes, like example.com/de.`);
    if (SitePublicAddress.reservedRoots().includes(address.path)) {
      throw new Error(`Public address "${raw}" uses ${address.path}, which every site already serves; choose another path.`);
    }
    return address.toString();
  }

  toString(): string {
    return `${this.host}${this.path}`;
  }

  /** The request as the site itself knows it (`/de/prices` is its `/prices`), or null when it is not for this site. */
  inner(url: string): string | null {
    if (url === this.path) return '/';
    if (url.startsWith(`${this.path}/`)) return `/${url.slice(this.path.length).replace(/^\/+/, '')}`;
    return url.startsWith(`${this.path}?`) ? `/${url.slice(this.path.length)}` : null;
  }

  /** Whether this path is, or leads to, a console opened at `consolePath` of the same host. */
  covers(consolePath: string | null | undefined): boolean {
    return Boolean(consolePath) && this.inner(String(consolePath)) !== null;
  }

  /** The site's own root-relative address as a visitor reaches it. */
  outer(url: string): string {
    if (!url.startsWith('/') || url.startsWith('//') || this.inner(url) !== null) return url;
    return url === '/' ? this.path : url.startsWith('/?') || url.startsWith('/#') ? `${this.path}${url.slice(1)}` : `${this.path}${url}`;
  }

  /** The first segments every storefront host already sends somewhere else. */
  private static reservedRoots(): string[] {
    return [ApiVersionUtils.API_BASE_PATH, StorageConstants.ALL.DEFAULT_PUBLIC_URL, ...Object.keys(RequestSurfaceUtils.EXTENSION_ASSET_DIRS)]
      .map((prefix) => `/${String(prefix).split('/').filter(Boolean)[0] || ''}`);
  }
}
