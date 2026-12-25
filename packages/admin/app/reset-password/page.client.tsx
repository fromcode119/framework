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

export class ResetPasswordPage extends PasswordRecoveryPage {
  protected readonly isReset = true;
  protected readonly helpKey = 'reset';

  componentDidMount(): void {
    super.componentDidMount();
    const fromUrl = String(new URLSearchParams(window.location.search).get('token') || '').trim();
    if (fromUrl) this.token = fromUrl;
  }

  protected get heading(): { title: string; subtitle: string } {
    return { title: AdminI18n.t('login.reset.title'), subtitle: AdminI18n.t('login.reset.subtitle') };
  }

  /** The checks a person can fix before anything is sent; '' when the form may go. */
  private get problem(): string {
    if (!this.token) return AdminI18n.t('login.reset.tokenRequired');
    if (!this.newPassword || this.newPassword.length < 8) return AdminI18n.t('login.reset.tooShort');
    if (this.newPassword !== this.confirmPassword) return AdminI18n.t('login.reset.mismatch');
    return '';
  }

  protected async send(): Promise<void> {
    const problem = this.problem;
    if (problem) {
      this.error = problem;
      return;
    }
    const data = await AdminApi.post(AdminConstants.ENDPOINTS.AUTH.RESET_PASSWORD, { token: this.token, newPassword: this.newPassword });
    this.message = data?.message || AdminI18n.t('login.reset.done');
    this.newPassword = '';
    this.confirmPassword = '';
  }

  protected failureText(): string {
    return AdminI18n.t('login.reset.failed');
  }

  protected renderDefault(): ReactElement {
    return (
      <LoginShell help={this.help}>
        <LoginPageHeader title={this.heading.title} subtitle={this.heading.subtitle} />
        <form onSubmit={(event: FormEvent) => this.submit(event)} className="fc-login__form" noValidate>
          <LoginNotice message={this.error} tone={LoginNoticeTone.ERROR} />
          <LoginNotice message={this.message} tone={LoginNoticeTone.OK} />
          <LoginField id="fc-reset-token" label={AdminI18n.t('login.reset.token')} type={LoginFieldType.TEXT} autoComplete="one-time-code" value={this.token} onChange={(value) => { this.token = value.trim(); }} />
          <LoginField id="fc-reset-new" label={AdminI18n.t('login.reset.newPassword')} type={LoginFieldType.PASSWORD} autoComplete="new-password" value={this.newPassword} onChange={(value) => { this.newPassword = value; }} />
          <LoginField id="fc-reset-confirm" label={AdminI18n.t('login.reset.confirmPassword')} type={LoginFieldType.PASSWORD} autoComplete="new-password" value={this.confirmPassword} onChange={(value) => { this.confirmPassword = value; }} />
          <LoginSubmit label={AdminI18n.t('login.reset.submit')} isLoading={this.isLoading} />
          <div className="fc-login__links">
            <Button type="button" variant={ButtonVariant.GHOST} onClick={() => this.backToLogin()}>{AdminI18n.t('login.backToLogin')}</Button>
            <Button variant={ButtonVariant.GHOST} href={AdminConstants.ROUTES.AUTH.FORGOT_PASSWORD}>{AdminI18n.t('login.reset.needLink')}</Button>
          </div>
        </form>
      </LoginShell>
    );
  }
}
