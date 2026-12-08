import { OAuthPathConstants } from '@fromcode119/core';

/**
 * The OAuth endpoints an APP calls by itself: registration and the code exchange. They read no cookie
 * and act on no session — the client id's seal and the PKCE verifier are their proof — so there is no
 * ambient authority for a cross-site post to ride on, and a native app cannot send this site's CSRF
 * header. The consent POST (`/oauth/authorize`) is NOT one of them: it acts on the signed-in session.
 */
export class OAuthRouteUtils {
  static isAppCalledPath(pathname: string): boolean {
    const path = String(pathname || '').replace(/\/+$/, '');
    return [OAuthPathConstants.API.TOKEN, OAuthPathConstants.API.REGISTER].some((tail) => path.endsWith(tail));
  }
}
