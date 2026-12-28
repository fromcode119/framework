import { AuthView } from '@react/auth/enums/auth-view.enum';
import { FormEvent, ReactNode } from 'react';
import { AppPathConstants, RouteConstants } from '@fromcode119/core/client';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { AuthVerifyStatus } from '@react/auth/enums/auth-verify-status.enum';
import { IAuthFormProps } from '@react/auth/interfaces/auth-form-props.interface';
import { IAuthEmailChangeFormState } from '@react/auth/interfaces/auth-email-change-form-state.interface';

/**
 * Framework-default "confirm your new email address" page. The link in the message sent to the new address
 * carries `?token=`; the page redeems it on arrival. Without a token, or when the server refused it, the
 * visitor may paste one and try again.
 *
 * The link lands here wherever the account is used (the site, an app, the console), so the page exists even on
 * a site with no sign-in of its own; only the link to the site's forgot-password page needs one (`siteSignIn`).
 *
 * A token is redeemed once per page load, as `AuthVerifyForm` does: a second, already-used attempt would
 * paint "invalid link" over a change that worked.
 */
export class AuthEmailChangeForm extends AuthFormBase<IAuthFormProps & { siteSignIn?: boolean }, IAuthEmailChangeFormState> {
  private static readonly redeemed = new Map<string, Promise<unknown>>();

  state: IAuthEmailChangeFormState = { status: AuthVerifyStatus.NO_TOKEN, token: '', error: '' };

  componentDidMount(): void {
    super.componentDidMount();
    const token = this.browserState.readQueryParamFromWindow('token').trim();
    if (!token) return;
    this.setState({ token });
    void this.confirm(token);
  }

  private async confirm(token: string): Promise<void> {
    if (!token) {
      this.setState({ status: AuthVerifyStatus.FAILED, error: this.tr('auth.emailChange.missingToken', 'Paste the code from the email to confirm the new address.') });
      return;
    }
    this.setState({ status: AuthVerifyStatus.VERIFYING, error: '' });
    const request = AuthEmailChangeForm.redeemed.get(token) ?? this.systemAuth.confirmEmailChange(token, { silent: true, noDedupe: true });
    if (!AuthEmailChangeForm.redeemed.has(token)) {
      AuthEmailChangeForm.redeemed.set(token, request);
      // Only a confirmation is final; a refused attempt may be tried again.
      request.catch(() => AuthEmailChangeForm.redeemed.delete(token));
    }
    try {
      await request;
      this.setState({ status: AuthVerifyStatus.VERIFIED });
    } catch (error: unknown) {
      this.setState({
        status: AuthVerifyStatus.FAILED,
        error: this.errorMessage(error, this.tr('auth.emailChange.failed', 'The new address could not be confirmed. The link may have expired.')),
      });
    }
  }

  private handleSubmit(event?: FormEvent): void {
    event?.preventDefault();
    void this.confirm(this.state.token.trim());
  }

  private renderPasswordHelp(): ReactNode {
    if (!this.props.siteSignIn) return null;
    return (
      <p className="fc-auth__switch">
        {this.tr('auth.emailChange.passwordHelp', 'Need password help?')}{' '}
        <a href={AppPathConstants.AUTH.FORGOT_PASSWORD} className="fc-auth__link">{this.tr('auth.emailChange.resetPassword', 'Reset password')}</a>
      </p>
    );
  }

  render(): ReactNode {
    const { status, token, error } = this.state;
    if (status === AuthVerifyStatus.VERIFIED) {
      return (
        <div className="fc-auth__card" data-auth-view={AuthView.RESET.value}>
          <h1 className="fc-auth__title">{this.tr('auth.emailChange.doneTitle', 'Your email address is changed')}</h1>
          <div className="fc-auth__notice">{this.tr('auth.emailChange.doneBody', 'Sign in again with the new address.')}</div>
          {this.props.siteSignIn ? (
            <a href={RouteConstants.SEGMENTS.LOGIN} className="fc-auth__button" onClick={(event) => this.goToLogin(event)}>{this.tr('auth.verify.toLogin', 'Sign in')}</a>
          ) : null}
        </div>
      );
    }
    const verifying = status === AuthVerifyStatus.VERIFYING;
    return (
      <div className="fc-auth__card" data-auth-view={AuthView.RESET.value}>
        <h1 className="fc-auth__title">{this.tr('auth.emailChange.title', 'Confirm your new email address')}</h1>
        <p className="fc-auth__subtitle">{this.tr('auth.emailChange.subtitle', 'Finish changing the email address of your account.')}</p>
        <form method="post" onSubmit={(event) => this.handleSubmit(event)}>
          {error ? <div className="fc-auth__error">{error}</div> : null}
          {this.renderField(this.tr('auth.emailChange.token', 'Code'), 'text', token, (value) => this.setState({ token: value }), { name: 'token', autoComplete: 'one-time-code', placeholder: this.tr('auth.emailChange.tokenPlaceholder', 'Paste the code from the email') })}
          <button type="submit" disabled={verifying || !this.ready} className="fc-auth__button" {...this.waitingAttributes}>
            {verifying ? this.tr('auth.emailChange.confirming', 'Confirming…') : this.tr('auth.emailChange.submit', 'Confirm the new address')}
          </button>
        </form>
        {this.renderPasswordHelp()}
      </div>
    );
  }
}
