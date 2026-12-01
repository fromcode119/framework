import { ApiPathUtils } from '@core/api/api-path-utils';
import { CookieConstants } from '@core/constants/cookie.constants';
import { SystemApiPaths } from '@core/constants/system-api-paths.constants';

/**
 * The addresses and cookies of a circle's shared sign-in, used by the api (which answers them) and
 * the storefront (which sends visitors there).
 */
export class CircleSignInConstants {
  /** Under the auth routes, on a site's own host. */
  static readonly ROUTES = {
    GO: '/circle/go',
    WHO: '/circle/who',
    FINISH: '/circle/finish',
    HELLO: '/circle/hello',
    SEND: '/circle/send',
    ENTER: '/circle/enter',
    /** Asked by the storefront's server, not by a browser: is this site session still accepted? */
    ALIVE: '/circle/alive',
  } as const;

  /** The shared sign-in itself: only on the circle's sign-in site, httpOnly. */
  static readonly SESSION_COOKIE = CookieConstants.cookie('circle');
  /** One-time values that tie a code to the browser that asked for it. */
  static readonly STATE_COOKIE = CookieConstants.cookie('circle_state');
  static readonly HELLO_COOKIE = CookieConstants.cookie('circle_hello');
  /** On the sign-in site: where somebody sent to the common page goes back to. */
  static readonly RETURN_COOKIE = CookieConstants.cookie('circle_return');
  /** This browser session on this site has already asked whether it is known. */
  static readonly SEEN_COOKIE = CookieConstants.cookie('circle_seen');
  /** The session on this site has been offered to the circle. */
  static readonly LINKED_COOKIE = CookieConstants.cookie('circle_linked');
  /** The address a visitor was just sent back to, so it is not sent away again at once. */
  static readonly SKIP_COOKIE = CookieConstants.cookie('circle_skip');
  /** Added to the way back only when the browser returns no cookies, so it is never sent in a loop. */
  static readonly SKIP_PARAM = 'fc_circle';

  static readonly RETURN_PARAM = 'return';

  /** The path of one of those endpoints, as the browser asks for it. */
  static apiPath(route: string): string {
    return ApiPathUtils.versioned(`${SystemApiPaths.ALL.AUTH.BASE}${route}`);
  }
}
