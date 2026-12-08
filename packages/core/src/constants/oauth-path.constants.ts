/**
 * The addresses of the platform's own OAuth 2.1 authorization server: an outside app signs a person in
 * to a site the way apps sign in with a large provider — browser, consent, a key limited to that site.
 *
 * One declaration for the api (which serves the endpoints), the admin (which draws the consent page)
 * and the gateway (which must send the well-known documents to the api on every host), so the three
 * cannot drift apart.
 */
export class OAuthPathConstants {
  /** RFC 8414: where a client discovers every other address below. Served at the ROOT of a host. */
  static readonly AUTHORIZATION_SERVER_METADATA = '/.well-known/oauth-authorization-server';
  /** RFC 9728: which authorization server protects this host's resources. Also at the root. */
  static readonly PROTECTED_RESOURCE_METADATA = '/.well-known/oauth-protected-resource';
  /** The consent page — an ADMIN page, because the person must be signed in to the site to approve. */
  static readonly AUTHORIZE_PAGE = '/oauth/authorize';

  /** Api routes, under the api prefix. */
  static readonly API = {
    /** GET: what the consent page shows. POST: the person's Allow / Deny (session + CSRF). */
    AUTHORIZE: '/oauth/authorize',
    /** RFC 6749 §3.2: code → key. Called by the app itself, with no cookie. */
    TOKEN: '/oauth/token',
    /** RFC 7591 dynamic client registration. Called by the app itself, with no cookie. */
    REGISTER: '/oauth/register',
    /** The signed-in person's OWN connected apps: GET lists them, DELETE `/:tokenId` disconnects one. */
    CONNECTIONS: '/oauth/connections',
  } as const;

  /** The well-known documents the gateway must hand to the api on an app host. */
  static isMetadataPath(pathname: string): boolean {
    const path = String(pathname || '');
    return [OAuthPathConstants.AUTHORIZATION_SERVER_METADATA, OAuthPathConstants.PROTECTED_RESOURCE_METADATA]
      .some((base) => path === base || path.startsWith(`${base}/`));
  }
}
