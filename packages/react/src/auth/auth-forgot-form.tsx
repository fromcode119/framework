import { FormEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { AuthMode } from '@react/auth/enums/auth-mode.enum';
import { AuthView } from '@react/auth/enums/auth-view.enum';
import { AuthSentView } from '@react/auth/auth-sent-view';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { IAuthFormProps } from '@react/auth/interfaces/auth-form-props.interface';
import { IAuthForgotFormState } from '@react/auth/interfaces/auth-forgot-form-state.interface';

/**
 * Framework-default "forgot password" form: email → `systemAuth.forgotPassword`. The endpoint always
 * responds generically for privacy, so a network failure still lands on the neutral "check your inbox"
 * confirmation rather than leaking whether the address exists.
 */
export class AuthForgotForm extends AuthFormBase<IAuthFormProps, IAuthForgotFormState> {
  state: IAuthForgotFormState = { email: '', loading: false, sent: false, sentAgain: false, error: '' };

  private async handleSubmit(event?: FormEvent): Promise<void> {
    event?.preventDefault();
    const email = this.state.email.trim();
    if (!/\S+@\S+\.\S+/.test(email)) {
      this.setState({ error: this.tr('auth.forgot.invalidEmail', 'Please enter a valid email address.') });
      return;
    }
    this.setState({ loading: true, error: '' });
    try {
      await this.systemAuth.forgotPassword({ email, context: 'frontend' }, { silent: true, noDedupe: true });
      this.setState({ sent: true });
    } catch {
      // The endpoint always returns success for privacy; only a network failure lands here.
      this.setState({ sent: true });
    } finally {
      this.setState({ loading: false });
    }
  }

  private async sendAgain(): Promise<void> {
    await this.handleSubmit();
    this.setState({ sentAgain: true });
  }

  private switchToLogin(event: ReactMouseEvent): void {
    if (!this.props.onSwitchMode) return;
    event.preventDefault();
    this.props.onSwitchMode(AuthMode.LOGIN);
  }

  render(): ReactNode {
    const { email, loading, sent, sentAgain, error } = this.state;
    if (sent) {
      return (
        <AuthSentView
          {...this.props} view={AuthView.SENT} email={email.trim()} busy={loading} notice={sentAgain ? this.tr('auth.sent.sentAgain', 'Sent again.') : ''} error=""
          title={this.tr('auth.forgot.sentTitle', 'Check your inbox')}
          body={this.tr('auth.forgot.sentTo', 'If {{email}} has an account here, a link to set a new password is on its way. It works for a limited time.')}
          onAgain={() => void this.sendAgain()} onChange={() => this.setState({ sent: false, sentAgain: false })}
          backLabel={this.tr('auth.forgot.backToLogin', 'Back to sign in')} onBack={(event) => this.switchToLogin(event)}
        />
      );
    }
    return (
      <div className="fc-auth__card" data-auth-view={AuthView.FORGOT.value}>
        <h1 className="fc-auth__title">{this.tr('auth.forgot.title', 'Reset your password')}</h1>
        <p className="fc-auth__subtitle">{this.tr('auth.forgot.subtitle', 'Enter your account email and we will send you a reset link.')}</p>
        <form method="post" onSubmit={(event) => this.handleSubmit(event)}>
          {error ? <div className="fc-auth__error">{error}</div> : null}
          {this.renderField(this.tr('auth.email', 'Email'), 'email', email, (v) => this.setState({ email: v }), { autoComplete: 'email', name: 'email', placeholder: this.tr('auth.emailPlaceholder', 'you@example.com') })}
          <button type="submit" disabled={loading || !this.ready} className="fc-auth__button" {...this.waitingAttributes}>
            {loading ? this.tr('auth.forgot.submitting', 'Sending…') : this.tr('auth.forgot.submit', 'Send reset link')}
          </button>
        </form>
        <p className="fc-auth__switch">
          <a href={this.loginHref} className="fc-auth__link" onClick={(e) => this.switchToLogin(e)}>
            {this.tr('auth.forgot.backToLogin', 'Back to sign in')}
          </a>
        </p>
      </div>
    );
  }
}
