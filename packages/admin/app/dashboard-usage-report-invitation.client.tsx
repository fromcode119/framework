import { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { Alert } from '@/components/ui/view/alert.client';
import { Button } from '@/components/ui/view/button.client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { AdminComponent } from '@/components/view/admin-component.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminSystemSettingsClient } from '@/lib/settings/admin-system-settings-client';

/**
 * Asks an installation set up before the wizard had the question whether it will send the usage report.
 * Asked once: either answer is stored, and the switch stays in Settings → General.
 */
export class DashboardUsageReportInvitation extends AdminComponent {
  @prop declare onAnswered: () => void;

  @state isSaving = false;

  @bound private accept(): Promise<void> { return this.answer(true); }
  @bound private decline(): Promise<void> { return this.answer(false); }

  private async answer(enabled: boolean): Promise<void> {
    this.isSaving = true;
    try {
      await AdminSystemSettingsClient.update({ usage_report_enabled: enabled, usage_report_answered: 'true' });
      this.onAnswered();
    } catch (err: any) {
      this.runtime.notify.addNotification({ title: AdminI18n.t('settings.general.saveFailed'), message: err?.message || '', type: NotificationType.ERROR });
    } finally {
      this.isSaving = false;
    }
  }

  render(): ReactNode {
    return (
      <Alert tone="info" title={AdminI18n.t('settings.general.usageReportSend')} action={(
        <>
          <Button variant={ButtonVariant.GHOST} size={FieldSize.SM} onClick={this.decline} disabled={this.isSaving}>{AdminI18n.t('settings.general.usageReportNoThanks')}</Button>
          <Button variant={ButtonVariant.SECONDARY} size={FieldSize.SM} onClick={this.accept} disabled={this.isSaving}>{AdminI18n.t('settings.general.usageReportTurnOn')}</Button>
        </>
      )}>
        {AdminI18n.t('settings.general.usageReportSummary')} {AdminI18n.t('settings.general.usageReportNeverIncludes')}
      </Alert>
    );
  }
}
