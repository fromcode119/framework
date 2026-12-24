import { FormEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { AuthView } from '@react/auth/enums/auth-view.enum';
import { AuthSentView } from '@react/auth/auth-sent-view';
import { AuthMode } from '@react/auth/enums/auth-mode.enum';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { AuthBirthDateField } from '@react/auth/auth-birth-date-field';
import { AuthAside } from '@react/auth/auth-aside';
import { AuthSocialSignIn } from '@react/auth/auth-social-sign-in';
import { IAuthFormProps } from '@react/auth/interfaces/auth-form-props.interface';
import { IAuthRegisterFormState } from '@react/auth/interfaces/auth-register-form-state.interface';
import { SignupFieldMode, SignupPageMediaList, SystemConstants } from '@fromcode119/core/client';
import { Platform } from '@fromcode119/react-class-components';

/**
 * Framework-default registration form: firstName / lastName / email / password → `systemAuth.register`.
 * When the account is created without email verification it auto-signs-in (`systemAuth.login` + session
 * store) and navigates to `/account`; when verification is required it shows a "check your inbox" state.
 */
export class AuthRegisterForm extends AuthFormBase<IAuthFormProps, IAuthRegisterFormState> {
  state: IAuthRegisterFormState = {
    workspaceName: '', firstName: '', lastName: '', email: '', password: '', phone: '', birthDate: '',
    loading: false, error: '', verificationPending: false, emailNotSent: false, resending: false, resendError: '', sentAgain: false,
  };

  /**
   * Whether sign-up here also creates the person their own workspace or site — the site's platform record
   * says so (`signup_workspace_preset`). The form then asks for its name: the API requires it whenever a
   * preset is set, whether or not the offer also has a domain, so tying the field to the domain made every
   * sign-up on an offer without one refuse.
   */
  private get createsWorkspace(): boolean {
    return Boolean(String(this.systemSetting(SystemConstants.META_KEY.SIGNUP_WORKSPACE_PRESET) ?? '').trim());
  }

  private systemSetting(key: string): unknown {
    return ((this.globalSettings[SystemConstants.PUBLIC_SETTINGS_NAMESPACE] || {}) as Record<string, unknown>)[key];
  }

  private get phoneMode(): string {
    return SignupFieldMode.of(this.systemSetting(SystemConstants.META_KEY.SIGNUP_PHONE_FIELD));
  }

  private get birthDateMode(): string {
    return SignupFieldMode.of(this.systemSetting(SystemConstants.META_KEY.SIGNUP_BIRTH_DATE_FIELD));
  }

  /** What a field the site asks for still lacks; '' when nothing. */
  private profileProblem(): string {
    const { phone, birthDate } = this.state;
    if (this.phoneMode === SignupFieldMode.REQUIRED && !phone.trim()) return this.tr('auth.errors.phoneRequired', 'Please enter your phone number.');
    if (this.birthDateMode === SignupFieldMode.OFF) return '';
    if (birthDate === null) return this.tr('auth.errors.birthDateInvalid', 'Please enter a real birth date, or leave all three fields empty.');
    return this.birthDateMode === SignupFieldMode.REQUIRED && !birthDate ? this.tr('auth.errors.birthDateRequired', 'Please enter your birth date.') : '';
  }

  /** A provider sign-up that makes a workspace needs its name first, exactly as the form does. */
  private workspaceNameGiven(): boolean {
    if (this.state.workspaceName.trim()) return true;
    this.setState({ error: this.tr('auth.errors.workspaceNameRequired', 'Please enter the name of your business.') });
    if (Platform.isBrowser) document.querySelector<HTMLInputElement>('input[name="workspaceName"]')?.focus();
    return false;
  }

  private validate(): string {
    const { workspaceName, firstName, email, password } = this.state;
    if (this.createsWorkspace && !workspaceName.trim()) return this.tr('auth.errors.workspaceNameRequired', 'Please enter the name of your business.');
    if (!firstName.trim()) return this.tr('auth.register.firstNameRequired', 'Please enter your first name.');
    if (!/\S+@\S+\.\S+/.test(email.trim())) return this.tr('auth.register.invalidEmail', 'Please enter a valid email address.');
    return this.profileProblem();
  }

  private async handleSubmit(event?: FormEvent): Promise<void> {
    event?.preventDefault();
    const validationError = this.validate();
    if (validationError) {
      this.setState({ error: validationError });
      return;
    }
    this.setState({ loading: true, error: '' });
    const { email, password, firstName, lastName, workspaceName, phone, birthDate } = this.state;
    try {
      const data = await this.systemAuth.register(
        { email: email.trim(), password, firstName: firstName.trim(), lastName: lastName.trim(), next: this.requestedNext || undefined, ...(this.phoneMode !== SignupFieldMode.OFF && phone.trim() ? { phone: phone.trim() } : {}), ...(this.birthDateMode !== SignupFieldMode.OFF && birthDate ? { birthDate } : {}), ...(this.createsWorkspace ? { workspaceName: workspaceName.trim() } : {}) },
        { silent: true, noDedupe: true },
      );
      if (data && data.success === false) {
        throw { data };
      }
      if (data?.requiresEmailVerification) {
        // The server says whether the email left. Telling the person to check their inbox when it did
        // not leaves them waiting for a message that is never coming.
        this.setState({ loading: false, verificationPending: true, emailNotSent: data.emailDelivery === 'failed' });
        return;
      }
      const loginData = await this.systemAuth.login({ email: email.trim(), password }, { silent: true, noDedupe: true });
      if (loginData?.token) {
        this.session.storeSession(loginData.user);
        // Stays busy until the next page replaces this one (see AuthLoginForm).
        this.navigateAfterAuth();
        return;
      }
      this.setState({ loading: false, verificationPending: true });
    } catch (error: any) {
      this.setState({ loading: false, error: this.errorMessage(error, this.tr('auth.register.failed', 'Registration failed. Please try again.')) });
    }
  }

  private profileLabel(key: string, fallback: string, mode: string): string {
    const label = this.tr(key, fallback);
    return mode === SignupFieldMode.OPTIONAL ? `${label} (${this.tr('auth.register.optional', 'optional')})` : label;
  }

  private switchToLogin(event: ReactMouseEvent): void {
    if (!this.props.onSwitchMode) return;
    event.preventDefault();
    this.props.onSwitchMode(AuthMode.LOGIN);
  }

  private async handleResend(): Promise<void> {
    this.setState({ resending: true, resendError: '', sentAgain: false });
    try {
      const data = await this.systemAuth.resendVerification(this.state.email.trim(), { silent: true, noDedupe: true }, this.requestedNext || undefined);
      if (data?.emailDelivery === 'failed') throw new Error('');
      this.setState({ resending: false, emailNotSent: false, sentAgain: true });
    } catch (error: unknown) {
      this.setState({ resending: false, resendError: this.errorMessage(error, this.tr('auth.errors.emailSendFailed', 'We could not send the email. Please try again later.')) });
    }
  }

  private renderEmailNotSent(): ReactNode {
    const { resending, resendError } = this.state;
    return (
      <>
        <div className="fc-auth__error">
          {this.tr('auth.register.emailNotSentBody', 'Your account was created, but we could not send the confirmation email. Send it again; if it still does not arrive, contact us.')}
        </div>
        {resendError ? <div className="fc-auth__error">{resendError}</div> : null}
        <button type="button" disabled={resending} className="fc-auth__button" onClick={() => { void this.handleResend(); }}>
          {resending ? this.tr('auth.register.resending', 'Sending…') : this.tr('auth.register.resend', 'Send the confirmation email again')}
        </button>
      </>
    );
  }

  private renderVerificationPending(): ReactNode {
    const { emailNotSent, email, resending, resendError, sentAgain } = this.state;
    const backLabel = this.tr('auth.register.backToLogin', 'Back to sign in');
    if (!emailNotSent) {
      return (
        <AuthSentView
          {...this.props} view={AuthView.INBOX} email={email.trim()} busy={resending} error={resendError} notice={sentAgain ? this.tr('auth.sent.sentAgain', 'Sent again.') : ''}
          title={this.tr('auth.register.checkInboxTitle', 'Check your inbox')} body={this.tr('auth.register.sentTo', 'We sent a link to {{email}}. Open it to confirm the address, then sign in.')}
          onAgain={() => void this.handleResend()} backLabel={backLabel} onBack={(event) => this.switchToLogin(event)}
        />
      );
    }
    return (
      <div className="fc-auth__card" data-auth-view={AuthView.INBOX.value}>
        <h1 className="fc-auth__title">{this.tr('auth.register.emailNotSentTitle', 'Your account was created')}</h1>
        {this.renderEmailNotSent()}
        <p className="fc-auth__switch"><a href={this.loginHref} className="fc-auth__link" onClick={(e) => this.switchToLogin(e)}>{backLabel}</a></p>
      </div>
    );
  }

  render(): ReactNode {
    if (this.state.verificationPending) return this.renderVerificationPending();
    const { workspaceName, firstName, lastName, email, password, phone, loading, error } = this.state;
    const createsWorkspace = this.createsWorkspace;
    // Same as the sign-in form: a signed-in visitor must not see this before "you're signed in".
    const card = (
      <div className="fc-auth__card" data-auth-view={AuthView.REGISTER.value} {...this.bootNowAttributes}>
        <h1 className="fc-auth__title">{this.tr('auth.register.title', 'Create your account')}</h1>
        <p className="fc-auth__subtitle">{this.tr('auth.register.subtitle', 'It only takes a moment to get started.')}</p>
        <form method="post" onSubmit={(event) => this.handleSubmit(event)}>
          {error ? <div className="fc-auth__error">{error}</div> : null}
          {createsWorkspace ? this.renderField(this.tr('auth.register.workspaceName', 'Business or brand name'), 'text', workspaceName, (v) => this.setState({ workspaceName: v }), { autoComplete: 'organization', name: 'workspaceName' }) : null}
          <div className="fc-auth__names">
            {this.renderField(this.tr('auth.register.firstName', 'First name'), 'text', firstName, (v) => this.setState({ firstName: v }), { autoComplete: 'given-name', name: 'firstName' })}
            {this.renderField(this.tr('auth.register.lastName', 'Last name'), 'text', lastName, (v) => this.setState({ lastName: v }), { autoComplete: 'family-name', name: 'lastName' })}
          </div>
          {this.renderField(this.tr('auth.email', 'Email'), 'email', email, (v) => this.setState({ email: v }), { autoComplete: 'email', name: 'email', placeholder: this.tr('auth.emailPlaceholder', 'you@example.com') })}
          {this.renderField(this.tr('auth.password', 'Password'), 'password', password, (v) => this.setState({ password: v }), { autoComplete: 'new-password', name: 'password' })}
          {this.phoneMode !== SignupFieldMode.OFF ? this.renderField(this.profileLabel('auth.register.phone', 'Phone', this.phoneMode), 'tel', phone, (v) => this.setState({ phone: v }), { autoComplete: 'tel', name: 'phone' }) : null}
          {this.birthDateMode !== SignupFieldMode.OFF ? <AuthBirthDateField label={this.profileLabel('auth.register.birthDate', 'Birth date', this.birthDateMode)} onChange={(value: string | null) => this.setState({ birthDate: value })} /> : null}
          <button type="submit" disabled={loading || !this.ready} className="fc-auth__button">
            {loading ? this.tr('auth.register.submitting', 'Creating account…') : this.tr('auth.register.submit', 'Create account')}
          </button>
        </form>
        {/* Where sign-up also makes a workspace, the provider carries the business name typed above to it. */}
        <AuthSocialSignIn words={this.props.words} listed={this.props.ssoProviders} workspaceName={createsWorkspace ? workspaceName : undefined} canStart={createsWorkspace ? () => this.workspaceNameGiven() : undefined} />
        <p className="fc-auth__switch">
          {this.tr('auth.register.haveAccount', 'Already have an account?')}{' '}
          <a href={this.loginHref} className="fc-auth__link" onClick={(e) => this.switchToLogin(e)}>
            {this.tr('auth.register.loginLink', 'Sign in')}
          </a>
        </p>
      </div>
    );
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
}
