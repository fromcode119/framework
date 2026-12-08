import { ApiVersionUtils, OAuthPathConstants } from '@fromcode119/core';

/**
 * The OAuth endpoints an APP calls by itself: registration and the code exchange. They read no cookie
 * and act on no session — the client id's seal and the PKCE verifier are their proof — so there is no
 * ambient authority for a cross-site post to ride on, and a native app cannot send this site's CSRF
 * header. The consent POST (`/oauth/authorize`) is NOT one of them: it acts on the signed-in session.
 */
export class OAuthRouteUtils {
  static isAppCalledPath(pathname: string): boolean {
    const base = ApiVersionUtils.API_BASE_PATH;
    const raw = String(pathname || '').replace(/\/+$/, '');
    if (!raw.startsWith(`${base}/`)) return false;
    const path = raw.slice(base.length).replace(/^\/v\d+(?=\/)/, '');
    return path === OAuthPathConstants.API.TOKEN || path === OAuthPathConstants.API.REGISTER;
  }
}
