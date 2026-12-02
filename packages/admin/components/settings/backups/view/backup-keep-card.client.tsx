import type { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { SystemConstants } from '@fromcode119/core/client';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Card } from '@/components/ui/view/card.client';
import { NumberStepper } from '@/components/ui/number-stepper';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { Hint } from '@/components/ui/view/hint.client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import type { IBackupKeepReceiptView } from '@/components/settings/backups/interfaces/backup-keep-receipt-view.interface';
import { PendingSave } from '@/lib/settings/pending-save';
import { PendingSaves } from '@/lib/settings/pending-saves';
import { AdminSystemSettingsClient } from '@/lib/settings/admin-system-settings-client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * How many copies of the server backup are kept: daily, weekly, monthly.
 *
 * The job that makes the copies is a program on the server, not this platform, so these numbers reach
 * it through a file (`data/backup-retention.json`) and it answers in another. The line under the fields
 * shows that answer — when it last applied which numbers — so a number nothing reads says so instead of
 * looking like it is in force. The fields show the stored values; the seeded ones are 14, 8 and 3.
 */
export class BackupKeepCard extends AdminComponent {
  @prop declare receipt: IBackupKeepReceiptView | null;

  @state private daily = '';
  @state private weekly = '';
  @state private monthly = '';
  @state private loaded = false;

  /** What the page's save bar reads and writes for this card; made once the card is mounted. */
  private pending: PendingSave | null = null;

  async componentDidMount(): Promise<void> {
    this.pending = new PendingSave(
      () => ({ daily: this.daily, weekly: this.weekly, monthly: this.monthly }),
      () => this.save(),
      (values) => { this.daily = values.daily; this.weekly = values.weekly; this.monthly = values.monthly; },
    );
    try {
      const settings = await AdminSystemSettingsClient.getAll();
      this.daily = String(settings?.[SystemConstants.META_KEY.BACKUP_KEEP_DAILY] ?? '');
      this.weekly = String(settings?.[SystemConstants.META_KEY.BACKUP_KEEP_WEEKLY] ?? '');
      this.monthly = String(settings?.[SystemConstants.META_KEY.BACKUP_KEEP_MONTHLY] ?? '');
      this.loaded = true;
      this.pending?.mark();
    } catch {
      // Unreadable settings leave the fields disabled and blank: the page reports a store it cannot
      // read, and a number shown here would be a guess.
    }
  }

  @bound private onDaily(value: number | string): void { this.daily = String(value); }
  @bound private onWeekly(value: number | string): void { this.weekly = String(value); }
  @bound private onMonthly(value: number | string): void { this.monthly = String(value); }

  @bound
  private async save(): Promise<void> {
    try {
      await AdminSystemSettingsClient.update({
        [SystemConstants.META_KEY.BACKUP_KEEP_DAILY]: this.daily,
        [SystemConstants.META_KEY.BACKUP_KEEP_WEEKLY]: this.weekly,
        [SystemConstants.META_KEY.BACKUP_KEEP_MONTHLY]: this.monthly,
      });
      this.runtime.notify.notify(NotificationType.SUCCESS, AdminI18n.t('settings.infrastructure.saved'), AdminI18n.t('settings.components.backupKeepTitle'));
    } catch (err: any) {
      this.pending?.failed();
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('settings.infrastructure.notSaved'), err?.message || '');
    }
  }

  componentDidUpdate(): void {
    PendingSaves.changed();
  }

  componentWillUnmount(): void {
    this.pending?.dispose();
  }

  /** What the backup job reports, or the plain statement that it has not reported. */
  private get receiptLine(): string {
    const receipt = this.receipt;
    if (!receipt) return AdminI18n.t('settings.components.backupKeepNotApplied');
    return AdminI18n.t('settings.components.backupKeepAppliedOn', {
      when: new Date(receipt.readAt).toLocaleString(), daily: receipt.daily, weekly: receipt.weekly, monthly: receipt.monthly,
    });
  }

  private row(title: string, min: number, value: string, onChange: (value: number | string) => void): ReactNode {
    return (
      <SettingRow theme={this.theme} title={title} stacked description={AdminI18n.t('settings.components.backupKeepDescription')}>
        <div className="fc-settings-group">
          <div className="fc-settings-short fc-settings-short--narrow">
            <NumberStepper min={min} step={1} value={value} onChange={onChange} disabled={!this.loaded} />
          </div>
        </div>
      </SettingRow>
    );
  }

  render(): ReactNode {
    return (
      <Card title={AdminI18n.t('settings.components.backupKeepTitle')}>
        {this.row(AdminI18n.t('settings.components.backupKeepDaily'), 1, this.daily, this.onDaily)}
        {this.row(AdminI18n.t('settings.components.backupKeepWeekly'), 0, this.weekly, this.onWeekly)}
        {this.row(AdminI18n.t('settings.components.backupKeepMonthly'), 0, this.monthly, this.onMonthly)}
        <div className="fc-settings-note"><Hint>{this.receiptLine}</Hint></div>
      </Card>
    );
  }
}
