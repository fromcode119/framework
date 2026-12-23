import { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { NightlyBackupMode, SystemConstants } from '@fromcode119/core/client';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Card } from '@/components/ui/view/card.client';
import { NumberStepper } from '@/components/ui/number-stepper';
import { DateTimePicker } from '@/components/ui/date-time-picker/view/index.client';
import { DateTimePickerGranularity } from '@/components/ui/date-time-picker/enums/date-time-picker-granularity.enum';
import { Select } from '@/components/ui/view/select.client';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { Hint } from '@/components/ui/view/hint.client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { IBackupKeepReceiptView } from '@/components/settings/backups/interfaces/backup-keep-receipt-view.interface';
import { INightlyBackupStatusView } from '@/components/settings/backups/interfaces/nightly-backup-status-view.interface';
import { PendingSave } from '@/lib/settings/pending-save';
import { PendingSaves } from '@/lib/settings/pending-saves';
import { AdminSystemSettingsClient } from '@/lib/settings/admin-system-settings-client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * The nightly copies of this server: who makes them, at what hour, how many are kept — and, under the
 * fields, what actually happened. Each of the three answers says plainly what it means:
 *
 * - `platform`: the api makes the copy itself (`NightlyBackupRun`); the line reports its last run.
 * - `server`: a program on the server does; the numbers reach it through `data/backup-retention.json`
 *   and the line shows what it reported back, or that it never has.
 * - `off`: nothing makes copies, and the card says so.
 *
 * The fields show the stored values; the seeded ones are `platform`, 03:30, 14, 8 and 3.
 */
export class BackupKeepCard extends AdminComponent {
  @prop declare receipt: IBackupKeepReceiptView | null;
  @prop declare nightlyStatus: INightlyBackupStatusView | null;

  @state private mode = '';
  @state private at = '';
  @state private daily = '';
  @state private weekly = '';
  @state private monthly = '';
  @state private loaded = false;

  /** What the page's save bar reads and writes for this card; made once the card is mounted. */
  private pending: PendingSave | null = null;

  private static readonly KEYS = {
    mode: SystemConstants.META_KEY.BACKUP_NIGHTLY_MODE,
    at: SystemConstants.META_KEY.BACKUP_NIGHTLY_AT,
    daily: SystemConstants.META_KEY.BACKUP_KEEP_DAILY,
    weekly: SystemConstants.META_KEY.BACKUP_KEEP_WEEKLY,
    monthly: SystemConstants.META_KEY.BACKUP_KEEP_MONTHLY,
  } as const;

  async componentDidMount(): Promise<void> {
    this.pending = new PendingSave(
      () => ({ mode: this.mode, at: this.at, daily: this.daily, weekly: this.weekly, monthly: this.monthly }),
      () => this.save(),
      (values) => { this.mode = values.mode; this.at = values.at; this.daily = values.daily; this.weekly = values.weekly; this.monthly = values.monthly; },
    );
    try {
      const settings = await AdminSystemSettingsClient.getAll();
      const read = (key: string) => String(settings?.[key] ?? '');
      this.mode = read(BackupKeepCard.KEYS.mode);
      this.at = read(BackupKeepCard.KEYS.at);
      this.daily = read(BackupKeepCard.KEYS.daily);
      this.weekly = read(BackupKeepCard.KEYS.weekly);
      this.monthly = read(BackupKeepCard.KEYS.monthly);
      this.loaded = true;
      this.pending?.mark();
    } catch {
      // Unreadable settings leave the fields disabled and blank: the page reports a store it cannot
      // read, and a value shown here would be a guess.
    }
  }

  @bound private onMode(value: string): void { this.mode = value; }
  @bound private onAt(value: string | null): void { this.at = value || ''; }
  @bound private onDaily(value: number | string): void { this.daily = String(value); }
  @bound private onWeekly(value: number | string): void { this.weekly = String(value); }
  @bound private onMonthly(value: number | string): void { this.monthly = String(value); }

  @bound
  private async save(): Promise<void> {
    const keys = BackupKeepCard.KEYS;
    try {
      await AdminSystemSettingsClient.update({
        [keys.mode]: this.mode, [keys.at]: this.at, [keys.daily]: this.daily, [keys.weekly]: this.weekly, [keys.monthly]: this.monthly,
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

  private get modeMember(): NightlyBackupMode | null {
    return NightlyBackupMode.parse(this.mode);
  }

  private static when(iso: string): string {
    return new Date(iso).toLocaleString(AdminI18n.locale);
  }

  /** What happened, in the words of whoever makes the copies — or that nobody does. */
  private get statusLines(): string[] {
    const mode = this.modeMember;
    if (mode === NightlyBackupMode.OFF || !mode) return [AdminI18n.t('settings.components.backupNightlyOff')];
    if (mode === NightlyBackupMode.SERVER) {
      const receipt = this.receipt;
      return [receipt
        ? AdminI18n.t('settings.components.backupKeepAppliedOn', { when: BackupKeepCard.when(receipt.readAt), daily: receipt.daily, weekly: receipt.weekly, monthly: receipt.monthly })
        : AdminI18n.t('settings.components.backupKeepNotApplied')];
    }
    const status = this.nightlyStatus;
    const lines: string[] = [];
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(this.at)) lines.push(AdminI18n.t('settings.components.backupNightlyAtInvalid'));
    if (status?.lastError && status.lastAttemptAt) lines.push(AdminI18n.t('settings.components.backupNightlyFailed', { when: BackupKeepCard.when(status.lastAttemptAt), reason: status.lastError }));
    if (status?.lastSuccessAt) {
      lines.push(AdminI18n.t('settings.components.backupNightlyLast', { when: BackupKeepCard.when(status.lastSuccessAt) }));
      const leftOut = status.lastWarnings ?? [];
      if (leftOut.length) lines.push(AdminI18n.t('settings.components.backupNightlyLeftOut'), ...leftOut);
    } else lines.push(AdminI18n.t('settings.components.backupNightlyNone', { at: this.at }));
    lines.push(AdminI18n.t('settings.components.backupNightlySameDisk'));
    return lines;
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
    const mode = this.modeMember;
    const options = [
      { value: NightlyBackupMode.PLATFORM.value, label: AdminI18n.t('settings.components.backupNightlyModePlatform') },
      { value: NightlyBackupMode.SERVER.value, label: AdminI18n.t('settings.components.backupNightlyModeServer') },
      { value: NightlyBackupMode.OFF.value, label: AdminI18n.t('settings.components.backupNightlyModeOff') },
    ];
    return (
      <Card title={AdminI18n.t('settings.components.backupKeepTitle')}>
        <SettingRow theme={this.theme} title={AdminI18n.t('settings.components.backupNightlyMode')} stacked>
          <div className="fc-settings-group">
            <Select value={this.mode} options={options} onChange={this.onMode} disabled={!this.loaded} />
          </div>
        </SettingRow>
        {mode === NightlyBackupMode.PLATFORM ? (
          <SettingRow theme={this.theme} title={AdminI18n.t('settings.components.backupNightlyAt')} stacked description={AdminI18n.t('settings.components.backupNightlyAtDescription')}>
            <div className="fc-settings-group">
              <div className="fc-settings-short fc-settings-short--narrow">
                <DateTimePicker granularity={DateTimePickerGranularity.TIME} value={this.at} onChange={this.onAt} disabled={!this.loaded} />
              </div>
            </div>
          </SettingRow>
        ) : null}
        {mode === NightlyBackupMode.PLATFORM || mode === NightlyBackupMode.SERVER ? (
          <>
            {this.row(AdminI18n.t('settings.components.backupKeepDaily'), 1, this.daily, this.onDaily)}
            {this.row(AdminI18n.t('settings.components.backupKeepWeekly'), 0, this.weekly, this.onWeekly)}
            {this.row(AdminI18n.t('settings.components.backupKeepMonthly'), 0, this.monthly, this.onMonthly)}
          </>
        ) : null}
        <div className="fc-settings-note">
          {this.statusLines.map((line) => <Hint key={line}>{line}</Hint>)}
        </div>
      </Card>
    );
  }
}
