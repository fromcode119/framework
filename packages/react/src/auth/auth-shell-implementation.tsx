import { ReactNode } from 'react';
import { Platform } from '@fromcode119/react-class-components';
import { LocalPathUtils, RouteConstants, SdkClient, SignupPageMediaList, SystemConstants, SitePathUtils } from '@fromcode119/core/client';
import { AuthAside } from '@react/auth/auth-aside';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { AuthLoginForm } from '@react/auth/auth-login-form';
import { AuthRegisterForm } from '@react/auth/auth-register-form';
import { AuthForgotForm } from '@react/auth/auth-forgot-form';
import { AuthResetForm } from '@react/auth/auth-reset-form';
import { AuthVerifyForm } from '@react/auth/auth-verify-form';
import { AuthEmailChangeForm } from '@react/auth/auth-email-change-form';
import { AuthDetailsForm } from '@react/auth/auth-details-form';
import { AuthYourEmailForm } from '@react/auth/auth-your-email-form';
import { AuthView } from '@react/auth/enums/auth-view.enum';
import { AuthWords } from '@react/auth/auth-words';
import { AuthMode } from '@react/auth/enums/auth-mode.enum';
import { IAuthShellProps } from '@react/auth/interfaces/auth-shell-props.interface';
import { IAuthShellState } from '@react/auth/interfaces/auth-shell-state.interface';
import { AuthShell } from '@react/auth/auth-shell';
import { AuthTranslations } from '@react/auth/auth-translations';
import { LayoutPageContext } from '@react/theme-runtime/layout-page-context';

/**
 * The auth surface `AuthShell` renders inside its boundary — the framework-default auth page. A complete,
 * neutral (theme-agnostic, inline-styled, unbranded) renderer for the login / register / forgot-password /
 * reset-password surfaces so ANY install has working auth pages with no theme work. Additive: a branded
 * theme keeps its own auth pages and never mounts this.
 *
 * Registers itself as the boundary's default on evaluation (static initialiser below); the browser bridge
 * swaps in a `React.lazy` of this module so it stays out of the storefront's first chunk.
 *
 * The active surface comes from the `mode` prop, else from the URL path (`/login`, `/register`,
 * `/forgot-password`, `/reset-password`) — mirroring how AccountShell reads its section. Switching modes
 * is a client-side `history.pushState` + `setState` (with `<a href>` preserved for no-JS / middle-click).
 * If the server confirms a session for the stored user, it shows a "you're signed in" state instead.
 */
export class AuthShellImplementation extends AuthFormBase<IAuthShellProps, IAuthShellState> {
  protected static readonly registeredAsDefault = AuthShell.implementation.provideDefault(AuthShellImplementation);

  private boundPopState?: () => void;

  constructor(props: IAuthShellProps) {
    super(props);
    this.state = { mode: props.mode || AuthShellImplementation.readModeFromUrl(), signedInUser: null };
  }

  static readModeFromUrl(): AuthMode {
    if (!Platform.isBrowser) return AuthMode.LOGIN;
    return AuthMode.fromPath(SitePathUtils.pathname());
  }

  componentDidMount(): void {
    AuthTranslations.register();
    // Reset and verify (token links) are fresh actions even for a signed-in visitor, and the details page is
    // only for one — never short them.
    if (!this.state.mode.isForSignedIn) {
      // The marker can arrive without this host's cached user: the server writes it with the session,
      // domain-wide, so a sign-in finished on another host of the site leaves only the marker here.
      const user = this.session.readStoredUser();
      if (user || this.session.hasStoredSession()) void this.confirmStoredSession(user);
    }
    if (Platform.isBrowser) {
      this.boundPopState = () => this.setState({ mode: this.props.mode || AuthShellImplementation.readModeFromUrl() });
      window.addEventListener('popstate', this.boundPopState);
      window.addEventListener('authStateChanged', this.boundAuthChanged);
    }
  }

  /** Signed out elsewhere (another tab, the console): the "you're signed in" card gives way to the form. */
  private boundAuthChanged = (): void => {
    if (this.state.signedInUser && !this.session.hasStoredSession()) this.setState({ signedInUser: null });
  };

  /**
   * The stored user is only a cache — the session behind it may have expired. Trusting it alone showed
   * "you're signed in" to a visitor whose session the server had already dropped, and its button led to
   * the account route, whose guard sent them straight back here: a loop with no way to sign in. So the
   * signed-in state waits for the same probe the account guard uses (`/auth/me/person`). A 401 means
   * the cache is stale and is cleared; any other failure leaves it alone and simply shows the form.
   */
  private async confirmStoredSession(user: any): Promise<void> {
    try {
      // A guest is refused with 401 (thrown below); an answer is a session even without a person record.
      const res = await new SdkClient(this.api).getAuth().get(RouteConstants.SEGMENTS.ME_PERSON, { silent: true });
      if (res && typeof res === 'object' && 'person' in res) {
        this.setState({ signedInUser: user || res?.person || res?.data?.person });
        return;
      }
      this.session.clearSession();
    } catch (error: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      // The runtime api throws with the response's `statusCode` attached.
      if (error?.statusCode === 401) this.session.clearSession();
    }
  }

  componentWillUnmount(): void {
    if (Platform.isBrowser && this.boundPopState) {
      window.removeEventListener('popstate', this.boundPopState);
    }
    if (Platform.isBrowser) window.removeEventListener('authStateChanged', this.boundAuthChanged);
  }

  private switchMode(mode: AuthMode): void {
    if (Platform.isBrowser && window.history && typeof window.history.pushState === 'function') {
      // Keep where the person was going: `/register?next=/x` switched to sign-in must still lead to /x.
      const next = LocalPathUtils.safe(new URLSearchParams(window.location.search).get('next'));
      window.history.pushState({}, '', next ? `${mode.path}?next=${encodeURIComponent(next)}` : mode.path);
    }
    if (mode !== this.state.mode) this.setState({ mode });
  }

  /**
   * Ends this site's session and shows the form. Without it, a person who signed out of the place that sent
   * them here (`?next=`) found only a button leading straight back in.
   */
  private async signOutHere(): Promise<void> {
    try {
      await new SdkClient(this.api).getAuth().post(RouteConstants.SEGMENTS.LOGOUT, {}, { silent: true });
    } catch (error: unknown) {
      console.warn('[auth] sign out failed:', String((error as Error)?.message || error));
      return;
    }
    this.session.clearSession();
    this.setState({ signedInUser: null });
  }

  private renderSignedIn(): ReactNode {
    const user = this.state.signedInUser || {};
    const name = user.firstName || user.name || user.email || '';
    return (
      <div className="fc-auth__card" data-auth-view={AuthView.SIGNED_IN.value}>
        <h1 className="fc-auth__title">{this.tr('auth.signedIn.title', "You're signed in")}</h1>
        <p className="fc-auth__subtitle">
          {name
            ? this.tr('auth.signedIn.bodyNamed', 'Signed in as {{name}}.', { name })
            : this.tr('auth.signedIn.body', 'You are already signed in.')}
        </p>
        <a href={this.afterAuthPath} className="fc-auth__button">
          {this.requestedNext ? this.tr('auth.signedIn.continue', 'Continue') : this.tr('auth.signedIn.toAccount', 'Go to my account')}
        </a>
        <button type="button" className="fc-auth__link" onClick={() => void this.signOutHere()}>
          {this.tr('auth.signedIn.signOut', 'Sign in with another account')}
        </button>
      </div>
    );
  }

  /**
   * The form, with the sign-in providers (and whether the site has sign-in at all) the page carries: passed in by a
   * page design, or read from the page the theme layout is drawing — most layouts place this shell by URL and pass
   * it nothing else.
   */
  private renderForm(): ReactNode {
    return (
      <LayoutPageContext.context.Consumer>
        {(page) => (
          <AuthWords.context.Consumer>
            {(words) => this.renderFormFor(words, this.props.ssoProviders ?? page?.ssoProviders, this.props.siteSignIn ?? page?.siteSignIn === true, this.props.signUpPath ?? (page?.signUpPath as string | undefined), this.props.signInProvider ?? page?.signInProvider)}
          </AuthWords.context.Consumer>
        )}
      </LayoutPageContext.context.Consumer>
    );
  }

  private renderFormFor(words: Record<string, string>, ssoProviders: unknown, siteSignIn: boolean, signUpPath?: string, signInProvider?: unknown): ReactNode {
    const onSwitchMode = (mode: AuthMode) => this.switchMode(mode);
    switch (this.state.mode) {
      case AuthMode.REGISTER: return <AuthRegisterForm onSwitchMode={onSwitchMode} words={words} documentLocale={this.props.documentLocale} ssoProviders={ssoProviders} />;
      case AuthMode.FORGOT: return <AuthForgotForm onSwitchMode={onSwitchMode} words={words} documentLocale={this.props.documentLocale} />;
      case AuthMode.RESET: return <AuthResetForm onSwitchMode={onSwitchMode} words={words} documentLocale={this.props.documentLocale} />;
      case AuthMode.VERIFY: return <AuthVerifyForm onSwitchMode={onSwitchMode} words={words} documentLocale={this.props.documentLocale} />;
      case AuthMode.EMAIL_CHANGE: return <AuthEmailChangeForm onSwitchMode={onSwitchMode} words={words} documentLocale={this.props.documentLocale} siteSignIn={siteSignIn} />;
      case AuthMode.DETAILS: return <AuthDetailsForm words={words} documentLocale={this.props.documentLocale} />;
      case AuthMode.YOUR_EMAIL: return <AuthYourEmailForm provider={signInProvider} words={words} documentLocale={this.props.documentLocale} />;
      default: return <AuthLoginForm onSwitchMode={onSwitchMode} words={words} documentLocale={this.props.documentLocale} ssoProviders={ssoProviders} signUpPath={signUpPath} />;
    }
  }

  /** Beside the logo and pictures the site picked; with none picked, the card alone. */
  private framed(card: ReactNode): ReactNode {
    const logo = String(this.systemSetting(SystemConstants.META_KEY.SIGNUP_PAGE_LOGO) ?? '').trim();
    const images = SignupPageMediaList.of(this.systemSetting(SystemConstants.META_KEY.SIGNUP_PAGE_IMAGES));
    if (!logo && images.length === 0) return card;
    return (
      <div className="fc-auth__split">
        <AuthAside logo={logo} images={images} />
        {card}
      </div>
    );
  }

  render(): ReactNode {
    return this.framed(this.state.signedInUser ? this.renderSignedIn() : this.renderForm());
  }
}
