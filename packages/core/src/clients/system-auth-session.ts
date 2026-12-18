import { CookieConstants } from '@core/constants/cookie.constants';
import { BrowserStateClient } from '@core/clients/browser-state-client';
import { EnvUtils } from '@core/utils/env-utils';

export class SystemAuthSession {
  private static readonly USER_CACHE_KEY = 'userData' as const;
  private static readonly AUTH_STATE_EVENT = 'authStateChanged' as const;
  private static readonly CLIENT_TOKEN_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
  private readonly browserState = new BrowserStateClient();

  /** What the marker said when this page last looked; undefined until the page starts watching. */
  private static seen: boolean | undefined;
  private static readonly RECHECK_MS = 2_000;

  constructor() {
    this.migrateLegacyClientToken();
    this.adoptSsoHandoff();
    this.watchOtherTabs();
  }

  /**
   * A sign-in or sign-out made in ANOTHER tab or on another host of the site (the console signs out on its
   * own address) changes the domain-wide marker but tells this page nothing: its header kept saying
   * "signed in" until a reload. So when the page comes back into view, and every few seconds while it is in
   * view, it looks at the marker again and, when it changed, says so the way a sign-in or sign-out here does.
   */
  private watchOtherTabs(): void {
    if (EnvUtils.isServer() || SystemAuthSession.seen !== undefined) return;
    SystemAuthSession.seen = this.hasStoredSession();
    const recheck = () => {
      const now = this.hasStoredSession();
      if (now === SystemAuthSession.seen) return;
      SystemAuthSession.seen = now;
      if (!now) this.browserState.removeLocalValue(SystemAuthSession.USER_CACHE_KEY);
      this.dispatchAuthStateChanged();
    };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') recheck(); });
    window.addEventListener('focus', recheck);
    window.addEventListener('pageshow', recheck);
    // Two windows side by side are both visible, and neither is ever "shown" again: a glance at the cookie
    // every couple of seconds (no request) covers them.
    window.setInterval(() => { if (document.visibilityState === 'visible') recheck(); }, SystemAuthSession.RECHECK_MS);
  }

  /**
   * Completes a social sign-in on whatever page it returned to.
   *
   * A redirect sign-in ends with the server setting the httpOnly session cookie and redirecting, so no
   * login response reaches the page to store the user from. The server leaves the same summary a password
   * login returns in a short-lived readable cookie instead; the first session store on the next page
   * records it exactly as `storeSession` does and deletes it. Every theme's pages get this, not just the
   * framework's own sign-in form.
   */
  private adoptSsoHandoff(): void {
    if (EnvUtils.isServer()) return;
    const raw = this.browserState.readCookie(CookieConstants.SSO_HANDOFF);
    if (!raw) return;
    this.browserState.clearCookie(CookieConstants.SSO_HANDOFF);
    try {
      const json = atob(raw.replace(/-/g, '+').replace(/_/g, '/'));
      const user = JSON.parse(decodeURIComponent(Array.from(json, (ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, '0')}`).join('')));
      if (user?.id) this.storeSession(user);
    } catch {
      // A malformed handoff signs nobody in on the page; the server session still stands on its own.
    }
  }

  /**
   * Retires a client-written token cookie left in a browser by the previous scheme.
   *
   * Two things would otherwise break for anyone already signed in when this shipped: their session
   * carries no marker, so the UI would read them as signed OUT while their `httpOnly` cookie is still
   * perfectly valid; and the readable JWT would sit in their browser until it expired, up to seven
   * days of the exact exposure this change removes. Swapping one for the other on first construction
   * fixes both at once, and does nothing for a browser that never had the legacy cookie.
   */
  private migrateLegacyClientToken(): void {
    if (EnvUtils.isServer()) return;
    if (!this.browserState.readCookie(CookieConstants.CLIENT_AUTH_TOKEN)) return;

    this.browserState.writeCookie(
      CookieConstants.CLIENT_SESSION_MARKER,
      '1',
      { maxAgeSeconds: SystemAuthSession.CLIENT_TOKEN_MAX_AGE_SECONDS },
    );
    // Host-only, exactly as it was written — the server's domain-scoped httpOnly cookie is a
    // DIFFERENT entry and is untouched, so the session itself survives this.
    this.browserState.clearCookie(CookieConstants.CLIENT_AUTH_TOKEN);
  }

  /**
   * There is NO `getStoredToken()`. The session JWT is deliberately unreadable from the browser — it
   * lives only in the server's `httpOnly` cookie, which travels on its own with `credentials:
   * 'include'`. A method promising the token would either have to lie or re-expose it.
   */
  hasStoredSession(): boolean {
    return Boolean(this.browserState.readCookie(CookieConstants.CLIENT_SESSION_MARKER));
  }

  /**
   * Records that a session EXISTS plus the cached user for UI. Takes no token: the credential is the
   * server's `httpOnly` cookie, set by the login response, and the browser attaches it unaided.
   */
  storeSession(user: any): void {
    this.browserState.writeCookie(
      CookieConstants.CLIENT_SESSION_MARKER,
      '1',
      { maxAgeSeconds: SystemAuthSession.CLIENT_TOKEN_MAX_AGE_SECONDS },
    );

    if (EnvUtils.isServer()) {
      return;
    }

    this.browserState.writeLocalJson(SystemAuthSession.USER_CACHE_KEY, user || {});
    this.dispatchAuthStateChanged();
  }

  clearSession(): void {
    this.clearSessionMarker();
    // Also clear the legacy client-written token copy, so a browser carrying one from before this
    // change stops exposing a live JWT to scripts the moment the user signs out.
    this.browserState.clearCookie(CookieConstants.CLIENT_AUTH_TOKEN);

    if (EnvUtils.isServer()) {
      return;
    }

    this.browserState.removeLocalValue(SystemAuthSession.USER_CACHE_KEY);
    this.dispatchAuthStateChanged();
  }

  /**
   * The browser's own copy of the marker is for this host; the server's is for the whole domain
   * (`COOKIE_DOMAIN`), and only an expiry naming that domain removes it. The page is not told which parent
   * it is, so each is tried until the marker is gone.
   */
  private clearSessionMarker(): void {
    this.browserState.clearCookie(CookieConstants.CLIENT_SESSION_MARKER);
    if (EnvUtils.isServer()) return;
    const labels = window.location.hostname.split('.');
    for (let from = 0; from < labels.length - 1 && this.hasStoredSession(); from += 1) {
      this.browserState.clearCookie(CookieConstants.CLIENT_SESSION_MARKER, { domain: `.${labels.slice(from).join('.')}` });
    }
  }

  readStoredUser(): any | null {
    if (EnvUtils.isServer()) {
      return null;
    }

    const rawUser = this.browserState.readLocalJson<any | null>(SystemAuthSession.USER_CACHE_KEY, null);
    if (!this.hasStoredSession() || !rawUser) {
      return null;
    }

    try {
      return rawUser;
    } catch {
      this.clearSession();
      return null;
    }
  }

  mergeStoredUser(user: any): void {
    if (EnvUtils.isServer()) {
      return;
    }

    const current = this.readStoredUser() || {};
    this.browserState.writeLocalJson(SystemAuthSession.USER_CACHE_KEY, { ...current, ...(user || {}) });
    this.dispatchAuthStateChanged();
  }

  private dispatchAuthStateChanged(): void {
    if (EnvUtils.isServer()) {
      return;
    }
    SystemAuthSession.seen = this.hasStoredSession();

    window.dispatchEvent(new CustomEvent(SystemAuthSession.AUTH_STATE_EVENT));
  }
}
