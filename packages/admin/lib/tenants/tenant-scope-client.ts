import { AdminApi } from '@/lib/api';
import { AdminPathUtils } from '@/lib/admin-path';
import { AdminConstants } from '@/lib/constants/admin.constants';

/** The two scopes a console page can be in: the open site's, or the platform's over it. */
export class TenantScopeClient {
  /** Open the page now on screen among the platform's pages. The site stays chosen; the document is a new one. */
  static openHereOnPlatform(): void {
    const { pathname, search } = window.location;
    window.location.assign(AdminPathUtils.toPlatformPath(`${AdminPathUtils.fromBrowserPath(pathname)}${search}`));
  }

  /**
   * Whether this console's HOST binds it to one site — a site's own console host or path. The platform's
   * pages are not reachable from such a console, so nothing should offer them.
   */
  static async hostLocksSite(): Promise<boolean> {
    const response = await AdminApi.get(AdminConstants.ENDPOINTS.AUTH.TENANTS_AVAILABLE).catch(() => null);
    return response?.locked === true;
  }
}
