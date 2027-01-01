import { ClientRuntimeConstants } from '@core/constants/client-runtime.constants';

export class CookieConstants {
  static readonly AUTH_TOKEN = ClientRuntimeConstants.COOKIES.AUTH_TOKEN;
  static readonly AUTH_CSRF = ClientRuntimeConstants.COOKIES.AUTH_CSRF;
  static readonly AUTH_USER = ClientRuntimeConstants.COOKIES.AUTH_USER;
  static readonly LOCALE = ClientRuntimeConstants.COOKIES.LOCALE;
  static readonly CLIENT_AUTH_TOKEN = 'userToken' as const;
  static readonly ADMIN_EXPORT_AUTH_TOKEN = 'fromcode_token' as const;

  /**
   * A non-secret "there is a session" flag the BROWSER may read, holding no credential.
   *
   * The storefront login form used to write the JWT itself into a client cookie so the UI could tell
   * whether someone was signed in. That silently defeated the server's `httpOnly` on the SAME token:
   * the server's `userToken` is domain-scoped (`COOKIE_DOMAIN`) and the client's copy was host-only,
   * so the two coexisted and any script on the origin could read a 7-day session JWT and replay it
   * elsewhere. Verified live — `document.cookie` returned a 381-character token.
   *
   * The credential now lives ONLY in the server's `httpOnly` cookie, which the browser attaches on
   * its own (`credentials: 'include'`); this flag carries the signed-in state the UI actually needed.
   */
  static readonly CLIENT_SESSION_MARKER = CookieConstants.cookie('session');

  /**
   * A site's operator, recognised on the SITE'S OWN host while the site is still private.
   *
   * `AUTH_TOKEN` cannot do this job and never will. It is set host-scoped on purpose (see
   * AuthControllerCookieInfrastructure — a shared cookie domain produced "Token tenant mismatch"),
   * so the admin's session is never sent to the storefront, and on a customer's own apex domain
   * there is no shared domain to set it on in the first place.
   *
   * So this is a SEPARATE, narrower credential, minted for one site and exchanged onto that site's
   * host. It opens VISIBILITY ONLY: it says "this browser may read a site that is not published
   * yet", and nothing else — no account, no drafts, no permission of any kind. A `?preview=1`-style
   * parameter was tried once in this codebase and leaked drafts; this is server-validated,
   * single-use on the way in, and tenant-bound.
   */
  static readonly SITE_PREVIEW = CookieConstants.cookie('site_preview');

  /** What keeps a visitor who agreed on one side of a share or a comparison (`VisitorPass`). httpOnly; names nobody. */
  static readonly VISITOR_PASS = CookieConstants.cookie('visitor_pass');
  /** How a pass looks, signed. Anything else is not one and goes no further. */
  static readonly VISITOR_PASS_SHAPE = /^([A-Za-z0-9_-]{22})\.([0-9a-f]{64})$/;

  /**
   * One social sign-in in flight: its `state`, PKCE verifier and return path, sealed by a signed grant.
   * httpOnly, SameSite=Lax (it must ride the provider's redirect back), ten minutes, scoped to the SSO path.
   */
  static readonly SSO_STATE = CookieConstants.cookie('sso_state');

  /**
   * Who a provider said signed in, while the page asks for the address that provider did not give. Sealed by
   * a signed grant, httpOnly, and sent only to the endpoint that takes the address.
   */
  static readonly SSO_EMAIL = CookieConstants.cookie('sso_email');

  /**
   * The signed-in user summary a social sign-in hands to the storefront, which cannot read the httpOnly
   * session cookie: the same object a password login returns in its response body. Read once and deleted.
   */
  static readonly SSO_HANDOFF = CookieConstants.cookie('sso_handoff');

  /**
   * Credentials, and ONLY credentials.
   *
   * `AUTH_CSRF` is deliberately NOT here. It is not a credential — it is one half of a double-submit
   * pair that grants nothing on its own, and it is needed precisely when nobody is signed in: login,
   * password reset, and the first-run setup POST. Clearing it alongside the session meant the very
   * response that minted a token also expired it, and the next POST was answered 403 "Invalid CSRF
   * token". On a fresh installation that made `auth/setup` fail on the first attempt and succeed on a
   * later one, depending on which response reached the browser last — see AuthControllerLifecycle.
   */
  static readonly AUTH_COOKIES_TO_CLEAR = [
    CookieConstants.AUTH_TOKEN,
    CookieConstants.AUTH_USER,
    CookieConstants.CLIENT_AUTH_TOKEN,
    CookieConstants.CLIENT_SESSION_MARKER,
    CookieConstants.ADMIN_EXPORT_AUTH_TOKEN,
  ] as const;

  /**
   * Build a platform-namespaced cookie name from a plugin-supplied suffix. The framework owns the `fc_`
   * prefix, so plugins pass only the semantic part (`cookie('consent_vid')` → `fc_consent_vid`) instead
   * of hardcoding the prefix.
   */
  static cookie(name: string): string {
    return `${ClientRuntimeConstants.STORAGE_PREFIX}${String(name).trim()}`;
  }
}
