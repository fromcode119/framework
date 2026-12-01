import type { ReactElement } from 'react';
import { prop, state, bound } from '@fromcode119/react-class-components';
import { Badge } from '@/components/ui/view/badge.client';
import { BadgeVariant } from '@/components/ui/enums/badge-variant.enum';
import { Button } from '@/components/ui/view/button.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { SettingRowWidth } from '@/components/ui/enums/setting-row-width.enum';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Whether the account proved its email, and — while it has not — the button that confirms it for a
 * person whose confirmation email never arrived. Such an account cannot sign in; once confirmed, it can,
 * and a workspace its sign-up still owes it is made at that sign-in.
 *
 * Renders nothing where the record does not say (your own account's endpoint), and offers no button
 * where this site may not change the account's sign-in details.
 */
export class UserEmailConfirmationRow extends AdminComponent {
  declare props: Pick<UserEmailConfirmationRow, 'user' | 'onConfirmed'>;

  @prop declare user: any;
  @prop declare onConfirmed: () => void;

  @state confirming = false;

  @bound private async confirm(): Promise<void> {
    this.confirming = true;
    try {
      await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.USER_EMAIL_CONFIRMED(this.user.id), {});
      this.runtime.notify.notify(NotificationType.SUCCESS, AdminI18n.t('users.emailConfirmedTitle'), AdminI18n.t('users.emailConfirmedMessage', { email: this.user.email }));
      this.onConfirmed?.();
    } catch (error: any) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('users.emailConfirmFailed'), error?.message || '');
    } finally {
      this.confirming = false;
    }
  }

  render(): ReactElement | null {
    if (typeof this.user?.emailVerified !== 'boolean') return null;
    const confirmed = this.user.emailVerified;
    return (
      <SettingRow title={AdminI18n.t('users.emailConfirmation')} width={SettingRowWidth.AUTO}>
        <Badge variant={confirmed ? BadgeVariant.SUCCESS : BadgeVariant.WARNING}>{confirmed ? AdminI18n.t('users.emailConfirmed') : AdminI18n.t('users.emailNotConfirmed')}</Badge>
        {confirmed || this.user.identityLocked ? null : (
          <Button variant={ButtonVariant.SECONDARY} onClick={this.confirm} disabled={this.confirming}>{AdminI18n.t('users.confirmEmail')}</Button>
        )}
      </SettingRow>
    );
  }
}
