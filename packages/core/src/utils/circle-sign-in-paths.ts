import { RouteConstants } from '@core/constants/route.constants';
import { LocalPathUtils } from '@core/utils/local-path-utils';

/** Which pages of a site are about signing in, and where a person goes once they are. */
export class CircleSignInPaths {
  /** The sign-in and sign-up pages, with or without a language in front. */
  private static readonly PAGE = /^(?:\/[a-z]{2,3}(?:-[A-Za-z0-9]{2,4})?)?\/(?:login|register)\/?$/;

  /** The site a session token names. Read to decide where to look, never trusted: the api verifies it. */
  static siteOfToken(token: string): string {
    try {
      const body = String(token.split('.')[1] || '').replace(/-/g, '+').replace(/_/g, '/');
      return String(JSON.parse(atob(body))?.tenantId ?? '');
    } catch {
      return '';
    }
  }

  static isSignInPage(path: string): boolean {
    return CircleSignInPaths.PAGE.test(String(path || '').split(/[?#]/)[0]);
  }

  /** A path that is not a sign-in page stays; from a sign-in page the person goes to its `next`, else the account. */
  static afterSignIn(path: string): string {
    const safe = LocalPathUtils.safe(path) || '/';
    if (!CircleSignInPaths.isSignInPage(safe)) return safe;
    const next = LocalPathUtils.safe(new URL(safe, 'http://local').searchParams.get('next'));
    return next && !CircleSignInPaths.isSignInPage(next) ? next : RouteConstants.SEGMENTS.ACCOUNT;
  }
}
