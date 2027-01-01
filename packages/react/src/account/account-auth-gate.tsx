import { IAccountAuthGateState } from '@react/account/interfaces/account-auth-gate-state.interface';
import { AuthGateState } from '@react/account/enums/auth-gate-state.enum';
import { ReactNode } from 'react';
import { Platform, prop, state } from '@fromcode119/react-class-components';
import { AccountRouteUtils, RouteConstants, SdkClient, SitePathUtils } from '@fromcode119/core/client';
import { PluginComponent } from '@react/view/plugin-component.client';
import { AccountAuthClient } from '@react/account/auth-client';
import { AccountPageRecords } from '@react/account/account-page-records';
import { OpenFeatures } from '@react/features/open-features';
import { AccountTranslations } from '@react/account/account-translations';
import { AccountShellPlaceholder } from '@react/account/account-shell-placeholder';
import { AccountClass } from '@react/account/account-class';

/**
 * Auth gate for the framework AccountShell. The account renders client-side, so without this the full
 * shell (and every panel's data) is reachable by an unauthenticated visitor. The gate verifies the
 * session via `auth/me` on mount and ONLY renders its children when a real user is returned; otherwise
 * it shows a sign-in prompt and redirects to `/login?next=<path>` — failing CLOSED on any error so no
 * account content ever leaks to a guest.
 */
export class AccountAuthGate extends PluginComponent {
  @prop declare children?: ReactNode;
  /** The server that drew the page has already confirmed the session and that the account stays here: the page then carries it. */
  @state status: AuthGateState = AccountPageRecords.session() ? AuthGateState.AUTHED : AuthGateState.CHECKING;
  private static readonly UNAUTHORIZED = 401;
  /** Marks the account page a person was sent back to after being asked to sign in again. */
  private static readonly PROVE = 'signed-in-again';
  private mounted = false;
  private checking = false;

  componentDidMount(): void {
    this.mounted = true;
    AccountTranslations.register();
    if (this.status === AuthGateState.CHECKING) void this.check();
  }

  /** The runtime context can arrive after mount; the check starts the moment there is an api to ask. */
  componentDidUpdate(): void {
    if (this.status === AuthGateState.CHECKING) void this.check();
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private async check(): Promise<void> {
    // No api means the plugin runtime has not arrived yet, NOT that the visitor is a guest. The storefront
    // paints its first frame with no provider (`StorefrontRuntimeGate`) and then remounts the page inside
    // the runtime. Deciding here sent every signed-in customer to /login: this copy's request threw for
    // want of an api, and its redirect fired after the remounted gate had already shown the account.
    // Staying undecided costs nothing — the server guard has already turned guests away.
    if (!this.api || this.checking) return;
    this.checking = true;
    try {
      // `/auth/me/person` returns the signed-in person (200) and 401s for guests — the authoritative
      // session probe (`/auth/me` does not exist; `/auth/status` only reports install state).
      // A guest is refused with 401 (thrown); any answer is a session, with or without a person record —
      // an account that has none yet (an administrator created in the console) is still signed in.
      const res = await AccountAuthClient.of(this.api).get(RouteConstants.SEGMENTS.ME_PERSON, { silent: true });
      const ok = Boolean(res && typeof res === 'object' && 'person' in res);
      // Still deciding while the console is asked for, so the account never flashes before it is left.
      if (ok && await this.openedWorkspace()) return;
      // Known before the menu is drawn, so no section appears in it a moment later.
      if (ok) await OpenFeatures.load(this.api);
      if (this.mounted) this.setState({ status: ok ? AuthGateState.AUTHED : AuthGateState.GUEST });
      if (!ok) this.redirectToLogin();
    } catch (error) {
      // Only a 401 says "not signed in". A 429, a 5xx or a dropped connection says nothing about the
      // session: sending that customer to /login told a signed-in person they were signed out (and the
      // login page then answered "already signed in"). They get a retry instead; no content is shown.
      const guest = (error as { statusCode?: number } | null)?.statusCode === AccountAuthGate.UNAUTHORIZED;
      if (this.mounted) this.setState({ status: guest ? AuthGateState.GUEST : AuthGateState.UNAVAILABLE });
      if (guest) this.redirectToLogin();
    } finally {
      this.checking = false;
    }
  }

  /** Whether this visit is to the account's front page: the account path itself or its Overview. */
  private static isFrontPage(path: string): boolean {
    const base = RouteConstants.SEGMENTS.ACCOUNT;
    return path === base || path === `${base}/` || path === `${base}/overview`;
  }

  /**
   * The account lives in the console on a site that has a customers' console: none of these pages exist
   * there, and every one of them sends the person on, into the workspace the site sold them (the server
   * hands over a one-time key) or, with none, to the console's own address. On any other site only the
   * account's front page opens a sold workspace's console, and the rest of the account stays here.
   * Asking is best effort: whatever goes wrong, the person keeps the account page they came for.
   */
  private async openedWorkspace(): Promise<boolean> {
    if (!Platform.isBrowser) return false;
    const answer = await (async () => {
      try {
        const data: any = await new SdkClient(this.api).getSystemAuth().workspaceConsole({ silent: true, noDedupe: true });
        return { url: String(data?.url || ''), console: String(data?.console || ''), prove: data?.prove === true };
      } catch {
        return { url: '', console: '', prove: false };
      }
    })();
    // The console holds this person's workspace under the same address, and opens it once the address is
    // proved: signing in on the site again proves it. Asked once — a second visit goes to the console.
    if (answer.prove && !AccountAuthGate.reproving() && this.mounted) {
      await this.signInAgain();
      return true;
    }
    // The console holds the account too: a section other than the front page opens there, as itself.
    const section = AccountAuthGate.isFrontPage(SitePathUtils.pathname()) ? '' : AccountRouteUtils.currentSection();
    const target = answer.console
      ? (answer.url ? `${answer.url}${section ? `&section=${encodeURIComponent(section)}` : ''}` : answer.console)
      : (AccountAuthGate.isFrontPage(SitePathUtils.pathname()) ? answer.url : '');
    if (!target || !this.mounted) return false;
    // Replaced, not pushed: this page only passes the person on, and kept in the history it would be where
    // Back lands — a page that has already decided, showing its placeholder for good.
    window.location.replace(SitePathUtils.href(target));
    return true;
  }

  private static reproving(): boolean {
    return new URLSearchParams(window.location.search).has(AccountAuthGate.PROVE);
  }

  /** Ends this sign-in and sends the person to sign in again, back to this page marked as asked once. */
  private async signInAgain(): Promise<void> {
    try {
      await AccountAuthClient.of(this.api).post(RouteConstants.SEGMENTS.LOGOUT, {}, { silent: true });
    } catch {
      // Signed out or not, the sign-in page is where the person goes next.
    }
    const query = new URLSearchParams(window.location.search);
    query.set(AccountAuthGate.PROVE, '1');
    const next = encodeURIComponent(`${SitePathUtils.pathname()}?${query.toString()}`);
    window.location.replace(SitePathUtils.href(`${RouteConstants.SEGMENTS.LOGIN}?next=${next}`));
  }

  private retry = (): void => {
    this.setState({ status: AuthGateState.CHECKING });
  };

  private redirectToLogin(): void {
    // A gate that has been unmounted no longer speaks for the page: a remounted twin owns the decision.
    if (!Platform.isBrowser || !this.mounted) return;
    const next = encodeURIComponent(SitePathUtils.pathname() + window.location.search);
    // Framework-owned login path (RouteConstants), not a hardcoded literal.
    window.location.replace(SitePathUtils.href(`${RouteConstants.SEGMENTS.LOGIN}?next=${next}`));
  }

  render(): ReactNode {
    if (this.status === AuthGateState.AUTHED) return this.children;
    // Still deciding — a page whose server could not confirm the session, drawn the same way in the browser. Showing
    // "please sign in" here told signed-in visitors they were signed out for a beat, and rendering
    // nothing left the account URL opening to a hole. The shell's shape stands in until the answer
    // arrives; only a CONFIRMED guest sees the prompt.
    if (this.status === AuthGateState.CHECKING) return <AccountShellPlaceholder />;
    if (this.status === AuthGateState.UNAVAILABLE) {
      return (
        <div className={`${AccountClass.ROOT} ${AccountClass.of('gate')}`} role="alert">
          <h2 className={AccountClass.of('gate-title')}>{this.t('account.gate.unavailableTitle', undefined, 'We could not check your sign-in')}</h2>
          <p className={AccountClass.of('gate-body')}>{this.t('account.gate.unavailableBody', undefined, 'This is usually brief. Please try again in a moment.')}</p>
          <button type="button" className={AccountClass.of('btn', 'link')} onClick={this.retry}>
            {this.t('account.gate.retry', undefined, 'Try again')}
          </button>
        </div>
      );
    }
    return (
      <div className={`${AccountClass.ROOT} ${AccountClass.of('gate')}`}>
        <h2 className={AccountClass.of('gate-title')}>{this.t('account.gate.title', undefined, 'Please sign in')}</h2>
        <p className={AccountClass.of('gate-body')}>{this.t('account.gate.body', undefined, 'You need to be signed in to view your account.')}</p>
        {/* Framework-owned login path (RouteConstants), not a hardcoded literal. */}
        <a className={AccountClass.of('btn', 'link')} href={RouteConstants.SEGMENTS.LOGIN}>
          {this.t('account.gate.login', undefined, 'Sign in')}
        </a>
      </div>
    );
  }
}
