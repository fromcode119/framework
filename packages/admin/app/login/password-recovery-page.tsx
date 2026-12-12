import { FormEvent, ReactElement } from 'react';
import { state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminPageKeys } from '@/lib/appearance/admin-page-keys';
import { AdminPageRegistry } from '@/lib/appearance/admin-page-registry';
import { HostInfoClient } from '@/lib/tenants/host-info-client';
import { ILoginHelp } from '@/app/login/interfaces/login-help.interface';
import { IPasswordRecoveryController } from '@/lib/appearance/interfaces/password-recovery-controller.interface';

/**
 * The forgot-password and reset-password screens share this: the request, its outcome, and the
 * choice between the framework's own design and the workspace appearance's `PASSWORD_RECOVERY_FRAME`.
 * Nothing is drawn until the host has said whose console this is, so a workspace never sees the
 * framework's screen first and its own a moment later.
 */
export abstract class PasswordRecoveryPage extends AdminComponent {
  @state email = '';
  @state token = '';
  @state newPassword = '';
  @state confirmPassword = '';
  @state isLoading = false;
  @state error = '';
  @state message = '';
  @state workspace: { name: string; appearance: string } | null = null;
  @state hostChecked = false;

  protected abstract readonly isReset: boolean;
  protected abstract readonly helpKey: string;
  protected abstract get heading(): { title: string; subtitle: string };
  /** Sends the request; sets `message` on success or `error` for a problem the person can fix. */
  protected abstract send(): Promise<void>;
  protected abstract failureText(): string;
  protected abstract renderDefault(): ReactElement;

  private mounted = false;

  componentDidMount(): void {
    this.mounted = true;
    void HostInfoClient.workspace()
      .catch(() => null)
      .then((workspace) => {
        if (!this.mounted) return;
        this.workspace = workspace;
        this.hostChecked = true;
      });
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  protected async submit(event?: FormEvent): Promise<void> {
    event?.preventDefault();
    this.isLoading = true;
    this.error = '';
    this.message = '';
    try {
      await this.send();
    } catch (err: any) {
      this.error = err?.message || this.failureText();
    } finally {
      this.isLoading = false;
    }
  }

  protected backToLogin(): void {
    this.router.push(AdminConstants.ROUTES.AUTH.LOGIN);
  }

  protected get help(): ILoginHelp {
    const items = ['item1', 'item2', 'item3'].map((key) => AdminI18n.optional(`login.help.${this.helpKey}.${key}`)).filter(Boolean) as string[];
    return { title: AdminI18n.t(`login.help.${this.helpKey}.title`), items };
  }

  private get controller(): IPasswordRecoveryController {
    return {
      isReset: this.isReset,
      email: this.email,
      setEmail: (value: string) => { this.email = value; },
      resetCode: this.token,
      setResetCode: (value: string) => { this.token = value.trim(); },
      newPassword: this.newPassword,
      setNewPassword: (value: string) => { this.newPassword = value; },
      confirmPassword: this.confirmPassword,
      setConfirmPassword: (value: string) => { this.confirmPassword = value; },
      submit: (event?: FormEvent) => { void this.submit(event); },
      backToLogin: () => this.backToLogin(),
      requestNewLink: () => { this.router.push(AdminConstants.ROUTES.AUTH.FORGOT_PASSWORD); },
      isLoading: this.isLoading,
      error: this.error,
      message: this.message,
      workspace: this.workspace?.name || '',
      title: this.heading.title,
      subtitle: this.heading.subtitle,
    };
  }

  render(): ReactElement {
    if (!this.hostChecked) {
      return (
        <div className="fc-login" role="status" aria-label={AdminI18n.t('login.checking')}>
          <FrameworkIcons.Loader size={32} className="fc-login__spinner" aria-hidden="true" />
        </div>
      );
    }
    const Custom = AdminPageRegistry.shared.resolve(this.workspace?.appearance || '', AdminPageKeys.PASSWORD_RECOVERY_FRAME);
    if (Custom) return <Custom recovery={this.controller} />;
    return this.renderDefault();
  }
}
