import { FormEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { Platform } from '@fromcode119/react-class-components';
import { RouteConstants } from '@fromcode119/core/client';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { AuthSocialSignIn } from '@react/auth/auth-social-sign-in';
import { AuthView } from '@react/auth/enums/auth-view.enum';
import { AuthMode } from '@react/auth/enums/auth-mode.enum';
import { IAuthFormProps } from '@react/auth/interfaces/auth-form-props.interface';
import { IAuthLoginFormState } from '@react/auth/interfaces/auth-login-form-state.interface';

/**
 * Framework-default sign-in form: email + password → `systemAuth.login` → stores the session via the
 * framework `SystemAuthSession` → navigates to `?next=` (safe) or `/account`. Neutral inline styling,
 * loading/error states, and links across to register / forgot-password.
 */
export class AuthLoginForm extends AuthFormBase<IAuthFormProps, IAuthLoginFormState> {
  state: IAuthLoginFormState = { email: '', password: '', loading: false, error: '', unverified: false, resending: false, resendNotice: '' };

  /** English defaults for each `?signInLinkError=` code the emailed sign-in link comes back with; a locale pack translates `auth.login.linkErrors.<code>`. */
  private static readonly LINK_ERRORS: Record<string, string> = {
    invalid: 'This sign-in link is no longer valid. Use the newest link we emailed you, or ask for a new one from the page you signed up on.',
    password: 'This account has a password. Sign in with it and we will take you straight on.',
    inactive: 'This account is not active.',
    twoFactor: 'This account uses two-step verification. Please sign in with your email and password.',
  };

  componentDidMount(): void {
    super.componentDidMount();
    const code = this.browserState.readQueryParamFromWindow('signInLinkError');
    if (!code) return;
    const known = code in AuthLoginForm.LINK_ERRORS ? code : 'invalid';
    const words = this.tr(`auth.login.linkErrors.${known}`, AuthLoginForm.LINK_ERRORS[known]);
    // Having a password is how it should be, not a fault: the reader is only told to use it.
    if (known === 'password') this.setState({ resendNotice: words });
    else this.setState({ error: words });
  }

  private async handleSubmit(event?: FormEvent): Promise<void> {
    event?.preventDefault();
    const email = this.state.email.trim();
    if (!/\S+@\S+\.\S+/.test(email)) {
      this.setState({ error: this.tr('auth.login.invalidEmail', 'Please enter a valid email address.') });
      return;
    }
    if (!this.state.password) {
      this.setState({ error: this.tr('auth.login.passwordRequired', 'Please enter your password.') });
      return;
    }
    this.setState({ loading: true, error: '', unverified: false, resendNotice: '' });
    try {
      const data = await this.systemAuth.login(
        { email, password: this.state.password },
        { silent: true, noDedupe: true },
      );
      if (data?.token) {
        // The token itself is NOT stored: the login response already set the server's httpOnly
        // session cookie. `data.token` here only proves the login succeeded.
        this.session.storeSession(data.user);
        // Stays "Signing in…" until the next page replaces this one: clearing it here showed the idle
        // button again while a slow account page was still loading, which read as a login that did nothing.
        await this.openWorkspaceOrContinue();
        return;
      }
      throw new Error(data?.message || this.tr('auth.login.failed', 'Incorrect email or password.'));
    } catch (error: any) {
      const body = error?.response?.data || error?.data || error?.body || error?.payload || {};
      this.setState({
        loading: false,
        unverified: body?.requiresEmailVerification === true,
        error: this.errorMessage(error, this.tr('auth.login.failed', 'Incorrect email or password.')),
      });
    }
  }

  /**
   * Sends a new confirmation link to the address typed above. The first one may never have arrived (a full
   * inbox bounces it) and it expires in a day, so without this a person with the right password stays locked out.
   */
  private async resendConfirmation(): Promise<void> {
    const email = this.state.email.trim();
    this.setState({ resending: true });
    try {
      const data = await this.systemAuth.resendVerification(email, { silent: true, noDedupe: true }, this.requestedNext || undefined);
      this.setState({
        error: '',
        unverified: false,
        resendNotice: data?.alreadyVerified
          ? this.tr('auth.verify.alreadyVerified', 'This email is already confirmed. You can sign in.')
          : this.tr('auth.login.confirmationSent', 'We sent a new confirmation link to {{email}}. Open it, then sign in.', { email }),
      });
    } catch (error: any) {
      this.setState({ error: this.errorMessage(error, this.tr('auth.errors.emailSendFailed', 'We could not send the email. Please try again later.')) });
    } finally {
      this.setState({ resending: false });
    }
  }

  private renderUnverified(): ReactNode {
    const { resending } = this.state;
    return (
      <button type="button" disabled={resending} className="fc-auth__button fc-auth__button--secondary fc-auth__resend" onClick={() => void this.resendConfirmation()}>
        {resending ? this.tr('auth.verify.resending', 'Sending…') : this.tr('auth.login.resendConfirmation', 'Send a new confirmation link')}
      </button>
    );
  }

  /**
   * A sign-in with no page asked for, on a site that sold this account a workspace, opens that workspace's
   * console (it lives on its own address, so the server hands over a one-time key). Otherwise, or when that
   * answer fails, the usual next page: being signed in here never depends on the console. Asking for the
   * account page is asking for nothing: it is where a sign-in goes anyway, and a link to it from the site
   * (`/login?next=/account`) must not keep a customer out of the console they came for.
   */
  private async openWorkspaceOrContinue(): Promise<void> {
    if (!this.requestedNext || this.requestedNext === RouteConstants.SEGMENTS.ACCOUNT) {
      // With no workspace to open, a site whose account lives in its customers' console still goes there.
      const url = await this.systemAuth.workspaceConsole({ silent: true, noDedupe: true }).then((data: any) => String(data?.url || data?.console || ''), () => '');
      if (url && Platform.isBrowser) {
        window.location.assign(url);
        return;
      }
    }
    this.navigateAfterAuth();
  }

  private switchTo(mode: AuthMode, event: ReactMouseEvent): void {
    if (!this.props.onSwitchMode) return;
    event.preventDefault();
    this.props.onSwitchMode(mode);
  }

  /** The way in for someone without an account: the site's own sign-up page, else the framework's form in place. */
  private renderSignUpLink(): ReactNode {
    const path = this.props.signUpPath ?? RouteConstants.SEGMENTS.REGISTER;
    if (!path) return null;
    const inPlace = path === RouteConstants.SEGMENTS.REGISTER;
    return (
      <p className="fc-auth__switch">
        {this.tr('auth.login.noAccount', "Don't have an account?")}{' '}
        <a href={this.withNext(path)} className="fc-auth__link" onClick={inPlace ? (e) => this.switchTo(AuthMode.REGISTER, e) : undefined}>
          {this.tr('auth.login.registerLink', 'Create one')}
        </a>
      </p>
    );
  }

  render(): ReactNode {
    const { email, password, loading, error, unverified, resendNotice } = this.state;
    // A visitor who is already signed in lands here too, and only the runtime can tell: waiting for an
    // interaction would show them this form for seconds before "you're signed in" replaces it.
    return (
      <div className="fc-auth__card" data-auth-view={AuthView.LOGIN.value} {...this.bootNowAttributes}>
        <h1 className="fc-auth__title">{this.tr('auth.login.title', 'Sign in')}</h1>
        <p className="fc-auth__subtitle">{this.tr('auth.login.subtitle', 'Welcome back. Enter your details to continue.')}</p>
        <form method="post" onSubmit={(event) => this.handleSubmit(event)}>
          {error ? <div className="fc-auth__error">{error}</div> : null}
          {resendNotice ? <div className="fc-auth__notice fc-auth__notice--inline">{resendNotice}</div> : null}
          {unverified ? this.renderUnverified() : null}
          {this.renderField(this.tr('auth.email', 'Email'), 'email', email, (v) => this.setState({ email: v }), { autoComplete: 'email', name: 'email', placeholder: this.tr('auth.emailPlaceholder', 'you@example.com') })}
          {this.renderField(this.tr('auth.password', 'Password'), 'password', password, (v) => this.setState({ password: v }), { autoComplete: 'current-password', name: 'password' })}
          <div className="fc-auth__forgot">
            <a href={RouteConstants.SEGMENTS.FORGOT_PASSWORD} className="fc-auth__link" onClick={(e) => this.switchTo(AuthMode.FORGOT, e)}>
              {this.tr('auth.login.forgot', 'Forgot password?')}
            </a>
          </div>
          <button type="submit" disabled={loading || !this.ready} className="fc-auth__button" {...this.waitingAttributes}>
            {loading ? this.tr('auth.login.submitting', 'Signing in…') : this.tr('auth.login.submit', 'Sign in')}
          </button>
        </form>
        <AuthSocialSignIn words={this.props.words} listed={this.props.ssoProviders} />
        {this.renderSignUpLink()}
      </div>
    );
  }
}
