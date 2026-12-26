import { SitePathConstants } from '@core/constants/site-path.constants';
import { ConsoleMountUtils } from '@core/utils/console-mount-utils';
import { EnvUtils } from '@core/utils/env-utils';

/**
 * The path a site is shown under on another site's address (`example.com/de`), for browser code that builds
 * or reads addresses. The server never needs it: there the site is an ordinary site on its own host.
 */
export class SitePathUtils {
  /** `/de`, or `''` on a site shown at the root of its host (and on a server). */
  static current(): string {
    if (EnvUtils.isServer()) return '';
    return ConsoleMountUtils.sanitize(document.documentElement?.getAttribute(SitePathConstants.ATTRIBUTE));
  }

  /** A root-relative address of this site as the browser must ask for it. Every other address is left alone. */
  static href(path: string): string {
    if (SitePathConstants.SHARED_ROOTS.some((root) => path.startsWith(root))) return path;
    return ConsoleMountUtils.prefix(path, SitePathUtils.current());
  }

  /** The page's path as the site knows it: `/prices` on `example.com/de/prices`. */
  static pathname(): string {
    return EnvUtils.isServer() ? '' : ConsoleMountUtils.strip(window.location.pathname, SitePathUtils.current());
  }
}
