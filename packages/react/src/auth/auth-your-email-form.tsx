import { ChangeEvent, createRef, FormEvent, ReactNode } from 'react';
import { SitePathUtils } from '@fromcode119/core/client';
import { AuthView } from '@react/auth/enums/auth-view.enum';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { AuthSocialProvider } from '@react/auth/auth-social-provider';
import { IAuthYourEmailFormProps } from '@react/auth/interfaces/auth-your-email-form-props.interface';
import { IAuthYourEmailFormState } from '@react/auth/interfaces/auth-your-email-form-state.interface';

/**
 * The email address, for somebody who signed in through a provider that gave none. The server sends them here
 * with a ticket that says who they are at that provider, mails six digits to the address they type, and signs
 * them in when they type those back. All on one page: the sign-in they started is finished where it began.
 */
export class AuthYourEmailForm extends AuthFormBase<IAuthYourEmailFormProps, IAuthYourEmailFormState> {
  private static readonly CODE_LENGTH = 6;
  private static readonly REQUEST = { silent: true, noDedupe: true };

  state: IAuthYourEmailFormState = { email: '', code: '', loading: false, sent: false, sentAgain: false, error: '' };

  private readonly codeInput = createRef<HTMLInputElement>();

  /** Every code sent puts the cursor where it is typed. */
  componentDidUpdate(_props: IAuthYourEmailFormProps, before: IAuthYourEmailFormState): void {
    if (this.state.sent && before.loading && !this.state.loading) this.codeInput.current?.focus();
  }

  private async sendCode(event?: FormEvent): Promise<void> {
    event?.preventDefault();
    const again = this.state.sent;
    const email = this.state.email.trim();
    if (!/\S+@\S+\.\S+/.test(email)) {
      this.setState({ error: this.tr('auth.forgot.invalidEmail', 'Please enter a valid email address.') });
      return;
    }
    this.setState({ loading: true, sentAgain: false, error: '' });
    try {
      await this.systemAuth.giveSsoEmail({ email }, AuthYourEmailForm.REQUEST);
      this.setState({ loading: false, code: '', sent: true, sentAgain: again });
    } catch (failure: unknown) {
      this.setState({ loading: false, error: this.refusal(failure) });
    }
  }

  private async signIn(code: string): Promise<void> {
    if (this.state.loading) return;
    if (code.length !== AuthYourEmailForm.CODE_LENGTH) {
      this.setState({ error: this.tr('auth.errors.codeInvalid', 'That code is not correct.') });
      return;
    }
    this.setState({ loading: true, sentAgain: false, error: '' });
    try {
      const answer = await this.systemAuth.giveSsoEmail({ code, next: this.afterAuthPath }, AuthYourEmailForm.REQUEST);
      // Stays busy until the next page is here.
      window.location.assign(SitePathUtils.href(String(answer?.next || this.afterAuthPath)));
    } catch (failure: unknown) {
      this.setState({ loading: false, error: this.refusal(failure) });
    }
  }

  /** The last digit sends the code, typed or pasted. */
  private typeCode(event: ChangeEvent<HTMLInputElement>): void {
    const code = event.target.value.replace(/\D/g, '').slice(0, AuthYourEmailForm.CODE_LENGTH);
    const complete = code.length === AuthYourEmailForm.CODE_LENGTH && code !== this.state.code;
    this.setState({ code, error: '' });
    if (complete) void this.signIn(code);
  }

  /** A refused sign-in answers with its own code in `error`, worded as on the sign-in page; a refused request with `code`. */
  private refusal(failure: any): string { // eslint-disable-line @typescript-eslint/no-explicit-any
    const generic = this.tr('auth.social.errors.provider_error', 'Signing in with that account did not work. Please try again.');
    const body = failure?.response?.data || failure?.data || failure?.body || failure?.payload || {};
    if (body.code) return this.errorMessage(failure, generic);
    const key = `auth.social.errors.${String(body.error || '')}`;
    const translated = this.tr(key, '');
    return translated && translated !== key ? translated : generic;
  }

  private get provider(): AuthSocialProvider | undefined {
    return AuthSocialProvider.list({ providers: [this.props.provider] })[0];
  }

  private renderCard(title: string, subtitle: ReactNode, form: ReactNode, below: ReactNode): ReactNode {
    const { error, sentAgain } = this.state;
    const provider = this.provider;
    return (
      <div className="fc-auth__card" data-auth-view={AuthView.YOUR_EMAIL.value}>
        {provider ? <p className={`fc-auth__with fc-auth__with--${provider.key}`}>{this.tr('auth.yourEmail.with', 'Signing in with {{provider}}', { provider: provider.label })}</p> : null}
        <h1 className="fc-auth__title">{title}</h1>
        <p className="fc-auth__subtitle">{subtitle}</p>
        {error ? <div className="fc-auth__error" role="alert">{error}</div> : null}
        {sentAgain ? <div className="fc-auth__notice fc-auth__notice--inline" role="status">{this.tr('auth.yourEmail.sentAgain', 'We sent a new code.')}</div> : null}
        {form}
        <p className="fc-auth__switch">{below}</p>
      </div>
    );
  }

  private renderAddress(): ReactNode {
    const { email, loading } = this.state;
    return this.renderCard(
      this.tr('auth.yourEmail.title', 'Where can we write to you?'),
      this.tr('auth.yourEmail.subtitle', '{{provider}} did not give us your email. Enter it and your profile is ready.', { provider: this.provider?.label ?? '' }),
      <form method="post" noValidate onSubmit={(event) => void this.sendCode(event)}>
        {this.renderField(this.tr('auth.email', 'Email'), 'email', email, (value) => this.setState({ email: value }), { autoComplete: 'email', name: 'email' })}
        <button type="submit" disabled={loading || !this.ready} className="fc-auth__button" {...this.waitingAttributes}>
          {loading ? this.tr('auth.forgot.submitting', 'Sending…') : this.tr('auth.yourEmail.submit', 'Continue')}
        </button>
      </form>,
      <a href={this.loginHref} className="fc-auth__link" onClick={(event) => this.goToLogin(event)}>{this.tr('auth.yourEmail.otherWay', 'Sign in another way')}</a>,
    );
  }

  private renderCode(): ReactNode {
    const { email, code, loading } = this.state;
    const [before, after = ''] = this.tr('auth.yourEmail.sentTo', 'We sent 6 digits to {{email}}').split('{{email}}');
    return this.renderCard(
      this.tr('auth.yourEmail.codeTitle', 'Enter the code'),
      <>{before}<b className="fc-auth__address">{email.trim()}</b>{after}</>,
      <form method="post" noValidate onSubmit={(event) => { event.preventDefault(); void this.signIn(code); }}>
        <label className="fc-auth__field">
          <span className="fc-auth__label">{this.tr('auth.yourEmail.codeLabel', 'Code from the email')}</span>
          <input ref={this.codeInput} className="fc-auth__input fc-auth__code" type="text" name="code" value={code} autoComplete="one-time-code" inputMode="numeric" onChange={(event) => this.typeCode(event)} />
        </label>
        <button type="submit" disabled={loading} className="fc-auth__button">
          {loading ? this.tr('auth.login.submitting', 'Signing in…') : this.tr('auth.yourEmail.codeSubmit', 'Sign in')}
        </button>
      </form>,
      <>
        {this.tr('auth.yourEmail.nothing', 'Nothing there?')}{' '}
        <button type="button" className="fc-auth__link" disabled={loading} onClick={() => void this.sendCode()}>{this.tr('auth.yourEmail.again', 'New code')}</button>
        {' · '}
        <button type="button" className="fc-auth__link" disabled={loading} onClick={() => this.setState({ sent: false, sentAgain: false, code: '', error: '' })}>{this.tr('auth.yourEmail.change', 'Another email')}</button>
      </>,
    );
  }

  render(): ReactNode {
    return this.state.sent ? this.renderCode() : this.renderAddress();
  }
}
