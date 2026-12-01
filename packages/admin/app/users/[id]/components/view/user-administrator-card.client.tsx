import type { ReactElement } from 'react';
import { prop, state, bound } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { Card } from '@/components/ui/view/card.client';
import { Switch } from '@/components/ui/view/switch.client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Whether the account being viewed administers the whole platform. The owner switches it; another
 * administrator sees it stated; the owner's own page says it already (`UserOwnershipCard`).
 */
export class UserAdministratorCard extends AdminComponent {
  declare props: Pick<UserAdministratorCard, 'user' | 'onChanged'>;

  @prop declare user: any;
  @prop declare onChanged: () => void;

  @state private saving = false;

  @bound private async change(enabled: boolean): Promise<void> {
    this.saving = true;
    try {
      await AdminApi.put(AdminConstants.ENDPOINTS.SYSTEM.USER_ADMINISTRATOR(this.user.id), { enabled });
      this.onChanged?.();
    } catch (error: any) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('users.administratorNotChanged'), error?.message || '');
    } finally {
      this.saving = false;
    }
  }

  render(): ReactElement | null {
    const seat = this.user?.platformSeat;
    if (!seat || seat.owner || (!seat.mayManage && !seat.administrator)) return null;
    return (
      <Card title={AdminI18n.t('users.platformAdministrator')} icon={<FrameworkIcons.Shield size={18} className="fc-tone-warning" />}>
        {seat.mayManage ? (
          // The sentence is the switch's label: the card's title already names what is switched.
          <Switch
            checked={seat.administrator}
            disabled={this.saving}
            onChange={this.change}
            label={AdminI18n.t('users.platformAdministratorExplained')}
          />
        ) : <p className="text-sm py-2 fc-tone-muted">{AdminI18n.t('users.platformAdministratorExplained')}</p>}
      </Card>
    );
  }
}
