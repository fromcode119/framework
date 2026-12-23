import { AdminScopeHeaderConstants } from '@core/constants/admin-scope-header.constants';
import { ConsoleMountUtils } from '@core/utils/console-mount-utils';

/**
 * What a console page adds to every request it makes, so the api knows whether the page is one of the
 * open site's or one of the platform's (`AdminScopeHeaderConstants`). Nothing on a site's page, on a
 * storefront and on a server.
 */
export class ConsoleScopeHeaders {
  static current(): Record<string, string> {
    return AdminScopeHeaderConstants.isPlatformMount(ConsoleMountUtils.current())
      ? { [AdminScopeHeaderConstants.NAME]: AdminScopeHeaderConstants.PLATFORM }
      : {};
  }

  /** For the few requests a site's page makes about the platform (whether an update waits). */
  static platform(): Record<string, string> {
    return { [AdminScopeHeaderConstants.NAME]: AdminScopeHeaderConstants.PLATFORM };
  }

  /** For the few requests a platform page makes about the SITE it stands over (the reader's own language). */
  static site(): Record<string, string> {
    return { [AdminScopeHeaderConstants.NAME]: '' };
  }
}
