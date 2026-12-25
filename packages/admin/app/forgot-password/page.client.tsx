import { FormEvent, ReactElement } from 'react';

import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { PasswordRecoveryPage } from '@/app/login/password-recovery-page';
import { LoginShell } from '@/app/login/login-shell';
import { LoginPageHeader } from '@/app/login/login-page-header';
import { LoginField } from '@/app/login/login-field';
import { LoginSubmit } from '@/app/login/login-submit';
import { LoginNotice } from '@/app/login/login-notice';
import { LoginFieldType } from '@/app/login/enums/login-field-type.enum';
import { LoginNoticeTone } from '@/app/login/enums/login-notice-tone.enum';

export class ForgotPasswordPage extends PasswordRecoveryPage {
  protected readonly isReset = false;
  protected readonly helpKey = 'forgot';

  protected get heading(): { title: string; subtitle: string } {
    return { title: AdminI18n.t('login.forgot.title'), subtitle: AdminI18n.t('login.forgot.subtitle') };
  }

  protected async send(): Promise<void> {
    const data = await AdminApi.post(
      `${AdminConstants.ENDPOINTS.AUTH.FORGOT_PASSWORD}?context=admin`,
      { email: this.email, context: 'admin' },
      { headers: { 'X-Reset-Context': 'admin' } }
    );
    this.message = data?.message || AdminI18n.t('login.forgot.sent');
  }

  protected failureText(): string {
    return AdminI18n.t('login.forgot.failed');
  }

  protected renderDefault(): ReactElement {
    return (
      <LoginShell help={this.help}>
        <LoginPageHeader title={this.heading.title} subtitle={this.heading.subtitle} />
        <form onSubmit={(event: FormEvent) => this.submit(event)} className="fc-login__form" noValidate>
          <LoginNotice message={this.error} tone={LoginNoticeTone.ERROR} />
          <LoginNotice message={this.message} tone={LoginNoticeTone.OK} />
          <LoginField id="fc-forgot-email" label={AdminI18n.t('login.email')} type={LoginFieldType.EMAIL} autoComplete="username" autoFocus value={this.email} onChange={(value) => { this.email = value; }} />
          <LoginSubmit label={AdminI18n.t('login.forgot.send')} isLoading={this.isLoading} />
          <div className="fc-login__links">
            <Button type="button" variant={ButtonVariant.GHOST} onClick={() => this.backToLogin()}>{AdminI18n.t('login.backToLogin')}</Button>
          </div>
        </form>
      </LoginShell>
    );
  }
}
