import { FormEvent, ReactNode } from 'react';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { AuthSentView } from '@react/auth/auth-sent-view';
import { AuthView } from '@react/auth/enums/auth-view.enum';
import { AuthVerifyStatus } from '@react/auth/enums/auth-verify-status.enum';
import { IAuthFormProps } from '@react/auth/interfaces/auth-form-props.interface';
import { IAuthVerifyFormState } from '@react/auth/interfaces/auth-verify-form-state.interface';

/**
 * Framework-default "confirm your email" page. The emailed link carries `?token=`; the page redeems it
 * on arrival, so the visitor never types a token. Confirmed → a short message and the sign-in button,
 * nothing else. Only when there was no token or the server refused it does the page offer a new link.
 *
 * A token is redeemed once per page load: React's development double-mount would otherwise post it
 * twice and the second, already-used attempt would paint "invalid link" over a confirmation that worked.
 */
export class AuthVerifyForm extends AuthFormBase<IAuthFormProps, IAuthVerifyFormState> {
  private static readonly redeemed = new Map<string, Promise<{ workspace?: { url?: string; siteUrl?: string; siteHeld?: boolean; readyAt?: string } } | undefined>>();

  state: IAuthVerifyFormState = {
    status: AuthVerifyStatus.VERIFYING, error: '', email: '', resending: false, resendNotice: '', resendError: '', workspaceUrl: '', siteUrl: '', siteHeld: false, readyAt: '', sentTo: '', linkSpent: false,
  };

  componentDidMount(): void {
    super.componentDidMount();
    const token = this.browserState.readQueryParamFromWindow('token');
    if (!token) {
      this.setState({ status: AuthVerifyStatus.NO_TOKEN });
      return;
    }
    const request = AuthVerifyForm.redeemed.get(token)
      ?? this.systemAuth.verifyEmail(token, { silent: true, noDedupe: true }) as Promise<{ workspace?: { url?: string; siteUrl?: string; siteHeld?: boolean; readyAt?: string } } | undefined>;
    if (!AuthVerifyForm.redeemed.has(token)) {
      AuthVerifyForm.redeemed.set(token, request);
      // Only a confirmation is final; a refused attempt may be tried again.
      request.catch(() => AuthVerifyForm.redeemed.delete(token));
    }
    request.then(
      (data) => this.setState({ status: AuthVerifyStatus.VERIFIED, workspaceUrl: String(data?.workspace?.url || ''), siteUrl: String(data?.workspace?.siteUrl || ''), siteHeld: Boolean(data?.workspace?.siteHeld), readyAt: String(data?.workspace?.readyAt || '') }),
      (error: unknown) => this.setState({
        status: AuthVerifyStatus.FAILED,
        linkSpent: AuthVerifyForm.isLinkSpent(error),
        error: this.errorMessage(error, this.tr('auth.verify.failed', 'The confirmation did not succeed. Request a new link below.')),
      }),
    );
  }

  private async handleResend(event?: FormEvent): Promise<void> {
    event?.preventDefault();
    const email = this.state.email.trim();
    if (!/\S+@\S+\.\S+/.test(email)) {
      this.setState({ resendError: this.tr('auth.errors.emailRequired', 'Please enter a valid email address.'), resendNotice: '' });
      return;
    }
    this.setState({ resending: true, resendError: '', resendNotice: '' });
    try {
      const data = await this.systemAuth.resendVerification(email, { silent: true, noDedupe: true });
      if (data?.alreadyVerified) this.setState({ sentTo: '', resendNotice: this.tr('auth.verify.alreadyVerified', 'This email is already confirmed. You can sign in.') });
      else this.setState({ sentTo: email, resendNotice: this.state.sentTo === email ? this.tr('auth.sent.sentAgain', 'Sent again.') : '' });
    } catch (error: unknown) {
      this.setState({ resendError: this.errorMessage(error, this.tr('auth.errors.emailSendFailed', 'We could not send the email. Please try again later.')) });
    } finally {
      this.setState({ resending: false });
    }
  }

  /** The link was used, replaced or left too long: nothing is wrong with the account, it only needs a new link. */
  private static isLinkSpent(error: any): boolean { // eslint-disable-line @typescript-eslint/no-explicit-any
    const body = error?.response?.data || error?.data || error?.body || error?.payload || {};
    return ['tokenExpired', 'tokenInvalid'].includes(String(body?.code || ''));
  }

  /** The promised day, written in the page's language the way the visitor's own browser writes it. */
  private static day(readyAt: string): string {
    const page = document.documentElement.lang;
    const locale = navigator.language.startsWith(page.slice(0, 2)) ? navigator.language : page;
    return new Date(readyAt).toLocaleDateString(locale || undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  }

  private renderSent(): ReactNode {
    const { sentTo, resending, resendNotice, resendError } = this.state;
    return (
      <AuthSentView
        {...this.props} view={AuthView.INBOX} email={sentTo} busy={resending} notice={resendNotice} error={resendError}
        title={this.tr('auth.verify.missingTitle', 'Check your inbox')} body={this.tr('auth.verify.sentTo', 'If {{email}} has an account here, a new link is on its way. Open it to confirm the address.')}
        onAgain={() => void this.handleResend()} onChange={() => this.setState({ sentTo: '', resendNotice: '', status: AuthVerifyStatus.NO_TOKEN })}
        backLabel={this.tr('auth.register.backToLogin', 'Back to sign in')} onBack={(event) => this.goToLogin(event)}
      />
    );
  }

  private renderLoginButton(): ReactNode {
    return (
      <a href={this.loginHref} className="fc-auth__button" onClick={(event) => this.goToLogin(event)}>
        {this.tr('auth.verify.toLogin', 'Sign in')}
      </a>
    );
  }

  private renderResend(): ReactNode {
    const { email, resending, resendNotice, resendError } = this.state;
    if (resendNotice) return <div className="fc-auth__notice">{resendNotice}</div>;
    return (
      <form method="post" onSubmit={(event) => this.handleResend(event)}>
        {resendError ? <div className="fc-auth__error">{resendError}</div> : null}
        {this.renderField(this.tr('auth.email', 'Email'), 'email', email, (v) => this.setState({ email: v }), { autoComplete: 'email', name: 'email', placeholder: this.tr('auth.emailPlaceholder', 'you@example.com') })}
        <button type="submit" disabled={resending || !this.ready} className="fc-auth__button">
          {resending ? this.tr('auth.verify.resending', 'Sending…') : this.tr('auth.verify.resendSubmit', 'Send a new link')}
        </button>
      </form>
    );
  }

  render(): ReactNode {
    const { status, error } = this.state;
    if (this.state.sentTo) return this.renderSent();
    if (status === AuthVerifyStatus.VERIFYING) {
      return (
        <div className="fc-auth__card" data-auth-view={AuthView.VERIFYING.value}>
          <h1 className="fc-auth__title">{this.tr('auth.verify.title', 'Confirm your email')}</h1>
          <p className="fc-auth__subtitle">{this.tr('auth.verify.verifying', 'Confirming your email…')}</p>
        </div>
      );
    }
    if (status === AuthVerifyStatus.VERIFIED && this.state.siteHeld && this.state.siteUrl) {
      // The website exists but is still being prepared, so nothing here may call it ready: its own address says how far it is.
      return (
        <div className="fc-auth__card" data-auth-view={AuthView.BUILDING.value}>
          <h1 className="fc-auth__title">{this.tr('auth.verify.siteHeldTitle', 'We are building your website')}</h1>
          <p className="fc-auth__subtitle">{this.tr('auth.verify.siteHeldBody', 'Your email is confirmed. You can follow the work at the website\'s own address:')} <b className="fc-auth__address">{this.state.siteUrl.replace(/^https?:\/\/|\/$/g, '')}</b></p>
          {this.state.readyAt ? <p className="fc-auth__subtitle">{this.tr('auth.verify.siteHeldReady', 'It will be ready by {{day}}.', { day: AuthVerifyForm.day(this.state.readyAt) })}</p> : null}
          <a href={this.state.siteUrl} className="fc-auth__button">{this.tr('auth.verify.siteHeldOpen', 'See how it is going')}</a>
        </div>
      );
    }
    if (status === AuthVerifyStatus.VERIFIED && this.state.workspaceUrl) {
      // The sign-up created the person's own workspace. Signing in on this site opens its console
      // directly (the login form asks for the hand-over), so there is one sign-in, not one per address.
      return (
        <div className="fc-auth__card" data-auth-view={AuthView.CONFIRMED.value}>
          <h1 className="fc-auth__title">{this.tr('auth.verify.workspaceTitle', 'Your space is ready')}</h1>
          <div className="fc-auth__notice">{this.tr('auth.verify.workspaceBody', 'Your email is confirmed. Sign in here once and your space opens.')}</div>
          <a href={this.loginHref} className="fc-auth__button" onClick={(event) => this.goToLogin(event)}>{this.tr('auth.verify.workspaceOpen', 'Sign in and open your space')}</a>
          {this.state.siteUrl ? (
            <p className="fc-auth__switch">
              {this.tr('auth.verify.siteAddress', 'Your website:')}{' '}
              <a href={this.state.siteUrl} className="fc-auth__link">{this.state.siteUrl.replace(/^https?:\/\/|\/$/g, '')}</a>
            </p>
          ) : null}
        </div>
      );
    }
    if (status === AuthVerifyStatus.VERIFIED) {
      return (
        <div className="fc-auth__card" data-auth-view={AuthView.CONFIRMED.value}>
          <h1 className="fc-auth__title">{this.tr('auth.verify.successTitle', 'Your email is confirmed')}</h1>
          <div className="fc-auth__notice">{this.tr('auth.verify.successBody', 'Thank you. You can now sign in to your account.')}</div>
          {this.renderLoginButton()}
        </div>
      );
    }
    const failed = status === AuthVerifyStatus.FAILED;
    return (
      <div className="fc-auth__card" data-auth-view={(failed ? AuthView.EXPIRED : AuthView.INBOX).value}>
        <h1 className="fc-auth__title">
          {failed && this.state.linkSpent ? this.tr('auth.verify.spentTitle', 'That link no longer works') : failed ? this.tr('auth.verify.failedTitle', 'We could not confirm your email') : this.tr('auth.verify.missingTitle', 'Check your inbox')}
        </h1>
        {failed
          ? this.state.linkSpent
            ? <p className="fc-auth__subtitle">{this.tr('auth.verify.spentBody', 'A link works once and for a limited time. We can send you a new one now.')}</p>
            : <div className="fc-auth__error">{error}</div>
          : <p className="fc-auth__subtitle">{this.tr('auth.verify.missingBody', 'Open the confirmation link we sent to your email. Did not get it? Enter your email and we will send a new one.')}</p>}
        {status.offersResend ? this.renderResend() : null}
        <p className="fc-auth__switch">
          <a href={this.loginHref} className="fc-auth__link" onClick={(event) => this.goToLogin(event)}>{this.tr('auth.register.backToLogin', 'Back to sign in')}</a>
        </p>
      </div>
    );
  }
}
