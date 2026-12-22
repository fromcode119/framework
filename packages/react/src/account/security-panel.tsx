import { state } from '@fromcode119/react-class-components';
import { IAccountSecurityPanelState } from '@react/account/interfaces/account-security-panel-state.interface';
import { PasswordFieldName } from '@react/account/enums/password-field-name.enum';
import { ReactNode } from 'react';
import { RouteConstants, SdkClient } from '@fromcode119/core/client';
import { PluginComponent } from '@react/view/plugin-component.client';
import { AccountAuthClient } from '@react/account/auth-client';
import { AccountClass } from '@react/account/account-class';
import { AccountDeletionCard } from '@react/account/account-deletion-card';
import { PasswordInput } from '@react/auth/password-input';

/** Plugin-owned default Security section for the framework AccountShell. Lets the signed-in user
 * change their password via the framework auth API (CSRF-protected). Registered into `account.panels`. */
export class AccountSecurityPanel extends PluginComponent {
  @state currentPassword: string = '';
  @state newPassword: string = '';
  @state saving: boolean = false;
  @state message: string = '';
  @state isError: boolean = false;
  @state resetSent: boolean = false;
  static readonly accountSection = { key: 'security', labelKey: 'account.section.security', priority: 60, group: 'profile', descriptionKey: 'account.description.security' };

  private mounted = false;
  
  componentDidMount(): void { this.mounted = true; }
  componentWillUnmount(): void { this.mounted = false; }

  private async submit(): Promise<void> {
    if (!this.currentPassword || !this.newPassword) return;
    this.setState({ saving: true, message: '', isError: false });
    try {
      await AccountAuthClient.of(this.api).post(RouteConstants.SEGMENTS.CHANGE_PASSWORD, { currentPassword: this.currentPassword, newPassword: this.newPassword });
      if (this.mounted) this.setState({ saving: false, isError: false, message: this.t('account.security.changed'), currentPassword: '', newPassword: '' });
    } catch (error: any) {
      if (this.mounted) this.setState({ saving: false, isError: true, message: AccountAuthClient.errorMessage(error, this.t('account.security.failed')) });
    }
  }

  /**
   * Someone who no longer knows the current password cannot use the form above. The reset link goes to
   * the account's OWN e-mail, read from the person record, so it cannot be pointed at anyone else.
   */
  private async sendReset(): Promise<void> {
    this.setState({ saving: true, message: '', isError: false });
    try {
      const result: any = await AccountAuthClient.of(this.api).get(RouteConstants.SEGMENTS.ME_PERSON, { silent: true });
      const email = String((result?.person ?? result?.data?.person)?.email || '').trim();
      if (!email) throw new Error(this.t('account.security.resetFailed'));
      await new SdkClient(this.api).getSystemAuth().forgotPassword({ email, context: 'frontend' }, { silent: true, noDedupe: true });
      if (this.mounted) this.setState({ saving: false, resetSent: true, message: this.t('account.security.resetSent', { email }) });
    } catch (error: any) {
      if (this.mounted) this.setState({ saving: false, isError: true, message: AccountAuthClient.errorMessage(error, this.t('account.security.resetFailed')) });
    }
  }

  private input(key: PasswordFieldName, labelKey: string): ReactNode {
    return (
      <label className={AccountClass.of('field')}>
        {this.t(labelKey)}
        <PasswordInput
          inputClassName={AccountClass.of('input')}
          block={AccountClass.of('password')}
          autoComplete={key === PasswordFieldName.NEW_PASSWORD ? 'new-password' : 'current-password'}
          value={(this.state as any)[key.value]}
          onChange={(value: string) => this.setState({ [key.value]: value } as any)}
          showLabel={this.t('account.security.showPassword')}
          hideLabel={this.t('account.security.hidePassword')}
        />
      </label>
    );
  }

  render(): ReactNode {
    const { saving, message, isError } = this;
    return (
      <>
      <div className={AccountClass.of('card')}>
        <h2 className={AccountClass.of('h2')}>{this.t('account.security.heading')}</h2>
        <form method="post" className={AccountClass.of('fields')} onSubmit={(e) => { e.preventDefault(); void this.submit(); }}>
          {/* Hidden username field for password-manager / accessibility (browsers warn without one). */}
          <input className={AccountClass.of('sronly')} type="text" name="username" autoComplete="username" aria-hidden="true" tabIndex={-1} readOnly value="" />
          {this.input(PasswordFieldName.CURRENT_PASSWORD, 'account.security.current')}
          {this.input(PasswordFieldName.NEW_PASSWORD, 'account.security.new')}
          {message ? <p className={AccountClass.of(isError ? 'error' : 'success')}>{message}</p> : null}
          <div className={AccountClass.of('actions')}>
            <button className={AccountClass.of('btn')} type="submit" disabled={saving}>
              {saving ? this.t('account.security.saving') : this.t('account.security.change')}
            </button>
            <button className={AccountClass.of('textlink')} type="button" disabled={saving || this.resetSent} onClick={() => void this.sendReset()}>
              {this.t('account.security.forgot')}
            </button>
          </div>
        </form>
      </div>
      <AccountDeletionCard />
      </>
    );
  }
}
