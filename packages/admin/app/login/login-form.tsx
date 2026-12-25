import { TwoFactorMethod } from '@fromcode119/core/client';
import { FormEvent, ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';

import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { OtpInput } from '@/components/ui/view/otp-input.client';
import { UiFieldUtils } from '@/lib/ui';
import { LoginField } from '@/app/login/login-field';
import { LoginNotice } from '@/app/login/login-notice';
import { LoginFieldType } from '@/app/login/enums/login-field-type.enum';
import { LoginNoticeTone } from '@/app/login/enums/login-notice-tone.enum';
import { LoginSubmit } from '@/app/login/login-submit';
import { ILoginFieldErrors } from '@/app/login/interfaces/login-field-errors.interface';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The sign-in form, in its two steps. First the email and password; when the account has two-step
 * sign-in, the SAME form then asks only for the code — six boxes for the authenticator, or one field for
 * a backup code — with a way back to the first step. The email and password stay with the page and are
 * sent again with the code, which is what `/auth/login` expects.
 *
 * Every element keeps a stable `fc-login__*` class: an appearance's stylesheet restyles the form
 * through those, while the fields and the submit stay the framework's.
 */
export class LoginForm extends PureReactor {
  declare props: Pick<LoginForm, 'email' | 'password' | 'totpToken' | 'recoveryCode' | 'twoFactorMethod' | 'requiresTwoFactor' | 'isLoading' | 'error' | 'fieldErrors' | 'onSubmit' | 'onEmailChange' | 'onPasswordChange' | 'onForgotPassword' | 'onSelectTwoFactorMethod' | 'onTotpTokenChange' | 'onRecoveryCodeChange' | 'onBackToPassword'>;

  @prop declare email: string;
  @prop declare password: string;
  @prop declare totpToken: string;
  @prop declare recoveryCode: string;
  @prop declare twoFactorMethod: TwoFactorMethod;
  @prop declare requiresTwoFactor: boolean;
  @prop declare isLoading: boolean;
  @prop declare error: string;
  @prop declare fieldErrors: ILoginFieldErrors;
  @prop declare onSubmit: (e: FormEvent) => void;
  @prop declare onEmailChange: (value: string) => void;
  @prop declare onPasswordChange: (value: string) => void;
  @prop declare onForgotPassword: () => void;
  @prop declare onSelectTwoFactorMethod: (method: TwoFactorMethod) => void;
  @prop declare onTotpTokenChange: (value: string) => void;
  @prop declare onRecoveryCodeChange: (value: string) => void;
  @prop declare onBackToPassword: () => void;

  private renderCredentials(): ReactNode {
    return (
      <>
        <LoginField
          id="fc-login-email"
          label={AdminI18n.t('login.email')}
          type={LoginFieldType.EMAIL}
          autoComplete="username"
          autoFocus
          value={this.email}
          onChange={this.onEmailChange}
          error={this.fieldErrors.email}
        />
        <LoginField
          id="fc-login-password"
          label={AdminI18n.t('login.password')}
          type={LoginFieldType.PASSWORD}
          autoComplete="current-password"
          value={this.password}
          onChange={this.onPasswordChange}
          error={this.fieldErrors.password}
          aside={<Button type="button" variant={ButtonVariant.GHOST} className="fc-btn--mini fc-login__forgot" onClick={this.onForgotPassword}>{AdminI18n.t('login.forgotShort')}</Button>}
        />
        <LoginSubmit label={AdminI18n.t('login.signIn')} isLoading={this.isLoading} />
      </>
    );
  }

  private renderTwoFactor(): ReactNode {
    const totp = this.twoFactorMethod === TwoFactorMethod.TOTP;
    return (
      <>
        {totp ? (
          <>
            <OtpInput label={AdminI18n.t('login.twoFactorCode')} digitsOnly autoFocus groupSize={3} value={this.totpToken} onChange={this.onTotpTokenChange} invalid={Boolean(this.fieldErrors.totpToken)} />
            {this.fieldErrors.totpToken ? <span className={UiFieldUtils.TEXT.ERROR}>{this.fieldErrors.totpToken}</span> : null}
          </>
        ) : (
          <LoginField
            id="fc-login-recovery"
            label={AdminI18n.t('login.recoveryCode')}
            type={LoginFieldType.TEXT}
            autoComplete="off"
            autoFocus
            value={this.recoveryCode}
            onChange={(value) => this.onRecoveryCodeChange(value.toUpperCase())}
            error={this.fieldErrors.recoveryCode}
          />
        )}
        <LoginSubmit label={AdminI18n.t(totp ? 'login.verifyTotp' : 'login.useRecovery')} isLoading={this.isLoading} />
        <div className="fc-login__links">
          <Button type="button" variant={ButtonVariant.GHOST} onClick={() => this.onSelectTwoFactorMethod(totp ? TwoFactorMethod.RECOVERY : TwoFactorMethod.TOTP)}>
            {AdminI18n.t(totp ? 'login.twoFactor.useRecovery' : 'login.twoFactor.useAuthenticator')}
          </Button>
          <Button type="button" variant={ButtonVariant.GHOST} onClick={this.onBackToPassword}>{AdminI18n.t('login.backToLogin')}</Button>
        </div>
      </>
    );
  }

  render(): ReactNode {
    return (
      <form onSubmit={this.onSubmit} className="fc-login__form" noValidate>
        <LoginNotice message={this.error} tone={LoginNoticeTone.ERROR} />
        {this.requiresTwoFactor ? this.renderTwoFactor() : this.renderCredentials()}
      </form>
    );
  }
}
