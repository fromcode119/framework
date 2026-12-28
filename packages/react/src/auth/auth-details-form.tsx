import { FormEvent, ReactNode } from 'react';
import { Platform } from '@fromcode119/react-class-components';
import { RouteConstants, SdkClient, SignupFieldMode, SignupPhone, SitePathUtils, SystemConstants } from '@fromcode119/core/client';
import { AuthView } from '@react/auth/enums/auth-view.enum';
import { AuthFormBase } from '@react/auth/auth-form-base';
import { AuthControlField } from '@react/auth/auth-control-field';
import { DateInput } from '@react/controls/date-input';
import { PhoneInput } from '@react/controls/phone-input';
import { IAuthDetailsFormState } from '@react/auth/interfaces/auth-details-form-state.interface';
import { IAuthFormProps } from '@react/auth/interfaces/auth-form-props.interface';

/**
 * The phone number and birth date the site's sign-up asks for, for somebody who signed in through a provider
 * and never saw that form. It writes on the person's own record and goes on to `?next=`. The server sends a
 * person here (`SignupDetailsStep`); while the site requires a field there is no skipping it.
 */
export class AuthDetailsForm extends AuthFormBase<IAuthFormProps, IAuthDetailsFormState> {
  state: IAuthDetailsFormState = { phone: '', birthDate: '', loaded: false, loading: false, error: '' };

  componentDidMount(): void {
    super.componentDidMount();
    if (this.phoneMode === SignupFieldMode.OFF && this.birthDateMode === SignupFieldMode.OFF) this.navigateAfterAuth();
    else void this.loadPerson();
  }

  private get phoneMode(): string {
    return SignupFieldMode.of(this.systemSetting(SystemConstants.META_KEY.SIGNUP_PHONE_FIELD));
  }

  private get birthDateMode(): string {
    return SignupFieldMode.of(this.systemSetting(SystemConstants.META_KEY.SIGNUP_BIRTH_DATE_FIELD));
  }

  private get canSkip(): boolean {
    return this.phoneMode !== SignupFieldMode.REQUIRED && this.birthDateMode !== SignupFieldMode.REQUIRED;
  }

  /** What the record already has fills the fields; nobody signed in belongs on the sign-in page. */
  private async loadPerson(): Promise<void> {
    try {
      const res = await new SdkClient(this.api).getAuth().get(RouteConstants.SEGMENTS.ME_PERSON, { silent: true });
      const person = res?.person ?? {};
      const birthDate = String(person.birthDate || '').slice(0, 10);
      this.setState((state) => ({ loaded: true, phone: state.phone || String(person.phone || ''), birthDate: state.birthDate || birthDate }));
    } catch (error: any) { // eslint-disable-line @typescript-eslint/no-explicit-any
      if (error?.statusCode === 401 && Platform.isBrowser) window.location.assign(SitePathUtils.href(this.loginHref));
      else this.setState({ loaded: true });
    }
  }

  private problem(): string {
    const phone = this.state.phone.trim();
    if (this.phoneMode === SignupFieldMode.REQUIRED && !phone) return this.tr('auth.errors.phoneRequired', 'Please enter your phone number.');
    if (this.phoneMode !== SignupFieldMode.OFF && phone && !SignupPhone.isValid(phone)) return this.tr('auth.errors.phoneInvalid', 'Please enter a valid phone number.');
    if (this.birthDateMode === SignupFieldMode.OFF) return '';
    if (this.state.birthDate === null) return this.tr('auth.errors.birthDateInvalid', 'Please enter a real birth date, or leave the field empty.');
    return this.birthDateMode === SignupFieldMode.REQUIRED && !this.state.birthDate ? this.tr('auth.errors.birthDateRequired', 'Please enter your birth date.') : '';
  }

  private async save(event: FormEvent): Promise<void> {
    event.preventDefault();
    const error = this.problem();
    if (error) {
      this.setState({ error });
      return;
    }
    const phone = this.state.phone.trim();
    const given = {
      ...(this.phoneMode !== SignupFieldMode.OFF && phone ? { phone } : {}),
      ...(this.birthDateMode !== SignupFieldMode.OFF && this.state.birthDate ? { birthDate: this.state.birthDate } : {}),
    };
    this.setState({ loading: true, error: '' });
    try {
      if (Object.keys(given).length > 0) await new SdkClient(this.api).getAuth().patch(RouteConstants.SEGMENTS.ME_PERSON, given, { silent: true });
      // Stays busy until the next page replaces this one (see AuthLoginForm).
      this.navigateAfterAuth();
    } catch (failure: unknown) {
      this.setState({ loading: false, error: this.errorMessage(failure, this.tr('auth.details.failed', 'Your details could not be saved. Please try again.')) });
    }
  }

  private optionalWord(mode: string): string {
    return mode === SignupFieldMode.OPTIONAL ? this.tr('auth.register.optional', 'optional') : '';
  }

  render(): ReactNode {
    const { phone, birthDate, loaded, loading, error } = this.state;
    return (
      <div className="fc-auth__card" data-auth-view={AuthView.DETAILS.value} {...this.bootNowAttributes}>
        <h1 className="fc-auth__title">{this.tr('auth.details.title', 'Your details')}</h1>
        <form method="post" onSubmit={(event) => void this.save(event)}>
          {error ? <div className="fc-auth__error" role="alert">{error}</div> : null}
          {this.phoneMode !== SignupFieldMode.OFF ? (
            <AuthControlField id="fc-auth-phone" label={this.tr('auth.register.phone', 'Phone')} optional={this.optionalWord(this.phoneMode)}>
              <PhoneInput id="fc-auth-phone" name="phone" inputClass="fc-auth__input" value={phone} onChange={(value: string) => this.setState({ phone: value })} />
            </AuthControlField>
          ) : null}
          {this.birthDateMode !== SignupFieldMode.OFF ? (
            <AuthControlField id="fc-auth-birth-date" label={this.tr('auth.register.birthDate', 'Birth date')} optional={this.optionalWord(this.birthDateMode)}>
              <DateInput id="fc-auth-birth-date" inputClass="fc-auth__input" autoComplete="bday" value={birthDate || ''} onChange={(value: string | null) => this.setState({ birthDate: value })} />
            </AuthControlField>
          ) : null}
          <button type="submit" disabled={loading || !loaded} className="fc-auth__button">
            {loading ? this.tr('auth.details.submitting', 'Saving…') : this.tr('auth.details.submit', 'Save')}
          </button>
        </form>
        {this.canSkip ? <p className="fc-auth__switch"><a href={this.afterAuthPath} className="fc-auth__link" onClick={(event) => { event.preventDefault(); this.navigateAfterAuth(); }}>{this.tr('auth.details.skip', 'Skip')}</a></p> : null}
      </div>
    );
  }
}
