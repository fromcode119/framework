import { ReactElement, ReactNode } from 'react';
import { Reactor, prop, state, bound } from '@fromcode119/react-class-components';
import { BrowserStateClient, CookieConstants } from '@fromcode119/core/client';
import { AdminApi } from '@/lib/api';
import { AdminReturnPath } from '@/lib/admin-return-path';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AuthUtils } from '@/lib/auth-utils';
import { IAuthContextType } from '@/components/interfaces/auth-context-type.interface';
import { IUser } from '@/components/interfaces/user.interface';
import { AuthStore } from '@/components/view/auth-store.client';

/**
 * Hook-free class body of {@link AuthProvider}. The thin functional shim supplies `router`
 * (from `useRouter()`) as a prop; this class holds the user/isLoading state, runs the hydrate
 * logic in componentDidMount, and exposes the `login`/`logout` actions through the auth store.
 */
export class AuthProviderView extends Reactor {
  private static readonly browserState = new BrowserStateClient();

  /** Cookie lifetime for the readable user profile, matched to the auth token's scope. */
  private static readonly USER_COOKIE_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

  @prop declare router: { push: (href: string) => void };
  @prop declare children: ReactNode;

  @state private user: IUser | null = null;

  /** See `IAuthContextType.sessionRejected`. Cleared by a successful login. */
  @state private sessionRejected = false;

  @state private isLoading = true;

  /**
   * Guards the async hydrate from assigning state after unmount. Deliberately not named after the
   * removed React component API of a similar name, to avoid confusion with it.
   */
  private alive = false;

  componentDidMount(): void {
    this.alive = true;
    this.onUnmount(() => { this.alive = false; });
    void this.hydrateAuthState();
    // A tab outlives its session. Log out in a second tab, or let the seven days run out, and THIS
    // tab still holds the identity it snapshotted at mount — so it keeps painting a signed-in
    // console, and only finds out when a guarded request fails. Re-read the login signal whenever
    // the operator comes back to the tab.
    this.listen(window, 'focus', this.syncSessionSignal);
    this.listen(document, 'visibilitychange', this.syncSessionSignal);
  }

  /**
   * Re-derive "is anybody signed in" from the cookie, mid-session.
   *
   * `hydrateAuthState` already treats an absent `AUTH_USER` cookie as logged out — but only once, at
   * mount. This applies the SAME rule for as long as the tab lives, which is the whole fix: the
   * identity was a one-shot snapshot, and nothing re-derived it on a route change or a return to the
   * tab.
   *
   * ABSENT COOKIE ONLY. This never sets `sessionRejected`: no cookie means "logged out", which sends
   * you to login, and that is a different answer from "the server refused this session here", which
   * is how a workspace an account may not enter says so. Collapsing the two would replace that
   * explanation with a login form the operator would pass and still be refused by.
   */
  @bound private syncSessionSignal(): void {
    if (!this.alive || !this.user) return;
    const savedUser = AuthProviderView.browserState.readCookie(CookieConstants.AUTH_USER);
    if (savedUser && savedUser !== 'null' && savedUser !== 'undefined') return;
    this.user = null;
  }

  private async hydrateAuthState(): Promise<void> {
    const savedUser = AuthProviderView.browserState.readCookie(CookieConstants.AUTH_USER);

    if (savedUser && savedUser !== 'null' && savedUser !== 'undefined') {
      try {
        const parsed = JSON.parse(savedUser);
        if (parsed && typeof parsed === 'object' && parsed.email) {
          if (this.alive) {
            this.user = parsed;
            this.isLoading = false;
          }
          // Deliberately NO early return. Hydrating from the cookie paints the admin at once, but the
          // cookie is a snapshot taken at LOGIN and lives seven days — so a role change, a revoked
          // permission, or a flag that did not exist when the cookie was written (`platformAdmin`,
          // `multiTenant`) never reached a warm session. The refresh below is what keeps the client's
          // idea of the user honest; it was unreachable from here before this line.
        }
      } catch {
        console.error('[AuthProvider] Failed to parse user session');
      }
    }

    // No client login signal (the `AUTH_USER` cookie is written on every login) → the visitor is logged out.
    // `/auth/security` is auth-guarded, so probing it here only yields a 401 the browser logs as a console
    // error on the login screen. Show login instead of probing. (A valid HttpOnly session whose readable
    // user cookie was cleared re-logs-in rather than silently restoring — rare; login writes both, 7d each.)
    if (!savedUser || savedUser === 'null' || savedUser === 'undefined') {
      if (this.alive) this.isLoading = false;
      return;
    }

    try {
      const securityState = await AdminApi.get(AdminConstants.ENDPOINTS.AUTH.SECURITY, { noDedupe: true });
      const securityUser = securityState?.user;

      if (securityUser && typeof securityUser === 'object' && securityUser.email) {
        const domain = AuthUtils.getCookieDomain();
        AuthProviderView.browserState.writeCookie(CookieConstants.AUTH_USER, JSON.stringify(securityUser), {
          path: '/',
          domain,
          maxAgeSeconds: AuthProviderView.USER_COOKIE_MAX_AGE_SECONDS,
        });

        if (this.alive) this.user = securityUser;
      }
    } catch (error: any) {
      const status = Number(error?.status || 0);
      // 401/403 is the server saying this session is not valid HERE. The cookie it was painted from
      // is readable and scoped to the whole cookie domain, so it rides along to every tenant host —
      // which is how a workspace domain the account has no membership on rendered a full console,
      // named the operator in the header, and had every request behind it refused. Swallowing the
      // 401 was what kept that on screen. Drop the identity and record WHY, so the shell can tell a
      // stale session (→ login) from a workspace this account may not enter (→ say so).
      //
      // Anything else — a network failure, a 5xx — is not an answer about this session, so the
      // cached user stands rather than logging the operator out of a working console.
      if (status === 401 || status === 403) {
        if (this.alive) {
          this.user = null;
          this.sessionRejected = true;
        }
      } else {
        console.error('[AuthProvider] Failed to restore authenticated user:', error);
      }
    } finally {
      if (this.alive) this.isLoading = false;
    }
  }

  @bound
  private login(token: string | undefined, userData: IUser, returnTo?: string): void {
    // Note: We no longer set the auth token cookie manually on the client.
    // The backend now provides a secure HttpOnly cookie on the correct domain scope.
    // Setting it here again would cause duplicate cookies on different domain levels
    // (e.g. host-only 'admin.framework.local' vs global '.framework.local').

    // We only store the user profile for UI hydration.
    // We set it on the widest possible domain to match the auth token scope.
    const domain = AuthUtils.getCookieDomain();
    AuthProviderView.browserState.writeCookie(CookieConstants.AUTH_USER, JSON.stringify(userData), {
      path: '/',
      domain,
      maxAgeSeconds: AuthProviderView.USER_COOKIE_MAX_AGE_SECONDS,
    });
    this.user = userData;
    this.sessionRejected = false;
    this.router.push(AdminReturnPath.safe(returnTo) || AdminConstants.ROUTES.ROOT);
  }

  @bound
  private async logout(): Promise<void> {
    try {
      await AdminApi.post(AdminConstants.ENDPOINTS.AUTH.LOGOUT);
    } catch (e) {
      console.error("Logout request failed", e);
    }

    AuthUtils.purgeAuth();
    this.user = null;
    this.router.push(AdminConstants.ROUTES.AUTH.LOGIN);
  }

  private get value(): IAuthContextType {
    return {
      user: this.user,
      isLoading: this.isLoading,
      sessionRejected: this.sessionRejected,
      login: this.login,
      logout: this.logout,
      revalidate: this.syncSessionSignal,
    };
  }

  render(): ReactElement {
    return (
      <AuthStore.context.Provider value={this.value}>
        {this.children}
      </AuthStore.context.Provider>
    );
  }
}
