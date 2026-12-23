import { Hint } from '@/components/ui/view/hint.client';
import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { SettingRowWidth } from '@/components/ui/enums/setting-row-width.enum';
import { ReactNode } from 'react';
import { bound, state } from '@fromcode119/react-class-components';
import { SystemConstants } from '@fromcode119/core/client';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Card } from '@/components/ui/view/card.client';
import { Button } from '@/components/ui/view/button.client';
import { Switch } from '@/components/ui/view/switch.client';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { AdminSystemSettingsClient } from '@/lib/settings/admin-system-settings-client';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { SiteClock } from '@/lib/site-clock';
import { PendingSave } from '@/lib/settings/pending-save';
import { PendingSaves } from '@/lib/settings/pending-saves';

/**
 * The platform's IP databases (cities and networks): the switch, what is actually on disk, and the credit DB-IP's
 * licence requires.
 *
 * The switch is the `geo_ip_lookup` platform setting, written by the page's one save bar. Saving it asks the server to bring the files in
 * line straight away (install on, remove off), and the card then shows the server's answer — never a
 * state it assumed.
 */
export class GeoLocationCard extends AdminComponent {
  @state enabled = false;
  @state status: Record<string, any> | null = null;
  @state loaded = false;
  @state busy = false;

  /** What the page's one save bar reads and writes for this card. */
  private pending: PendingSave | null = null;

  async componentDidMount(): Promise<void> {
    this.pending = new PendingSave(() => this.enabled, () => this.save(), (value) => { this.enabled = value; });
    try {
      this.status = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.GEO);
      this.enabled = Boolean(this.status?.enabled);
      this.loaded = true;
      this.pending.mark();
    } catch (err: any) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('settings.infrastructure.geoUnavailable'), err?.message || '');
    }
  }

  componentDidUpdate(): void {
    PendingSaves.changed();
  }

  componentWillUnmount(): void {
    this.pending?.dispose();
  }

  @bound
  onToggle(value: boolean): void {
    this.enabled = value;
  }

  /** The setting first; then the file is brought in line, and a failure there is said but leaves the setting saved. */
  private async save(): Promise<void> {
    const value = this.enabled;
    this.busy = true;
    try {
      await AdminSystemSettingsClient.update({ [SystemConstants.META_KEY.GEO_IP_LOOKUP]: value ? 'true' : 'false' });
    } catch (err: any) {
      this.pending?.failed();
      this.busy = false;
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('settings.infrastructure.geoUpdateFailed'), err?.message || '');
      return;
    }
    try {
      this.status = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.GEO_UPDATE, {});
    } catch (err: any) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('settings.infrastructure.geoUpdateFailed'), err?.message || '');
    } finally {
      this.busy = false;
    }
  }

  @bound
  async updateNow(): Promise<void> {
    this.busy = true;
    try {
      this.status = await AdminApi.post(AdminConstants.ENDPOINTS.SYSTEM.GEO_UPDATE, {});
      const failed = Boolean(this.status?.lastError);
      this.runtime.notify.notify(
        failed ? NotificationType.ERROR : NotificationType.SUCCESS,
        AdminI18n.t(failed ? 'settings.infrastructure.geoUpdateFailed' : 'settings.infrastructure.geoUpdated'),
        failed ? String(this.status?.lastError) : '',
      );
    } catch (err: any) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('settings.infrastructure.geoUpdateFailed'), err?.message || '');
    } finally {
      this.busy = false;
    }
  }

  private static when(iso: unknown): string {
    const date = new Date(String(iso || ''));
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(AdminI18n.locale, { dateStyle: 'medium', timeStyle: 'short', hourCycle: SiteClock.hourCycle() });
  }

  /** What is on disk for one of the two databases, as a sentence. */
  private static databaseLine(database: Record<string, any> | null | undefined): string {
    if (!database?.edition) return AdminI18n.t('settings.infrastructure.geoDatabaseNone');
    return AdminI18n.t('settings.infrastructure.geoDatabaseInstalled', {
      edition: database.edition,
      size: String(Math.round((Number(database.sizeBytes) / (1024 * 1024)) * 10) / 10),
      installedAt: GeoLocationCard.when(database.installedAt),
    });
  }

  render(): ReactNode {
    const theme = this.theme;
    const status = this.status;
    const source = status?.source;
    return (
      <Card title={AdminI18n.t('settings.infrastructure.geoLocation')}>
        <SettingRow theme={theme} title={AdminI18n.t('settings.infrastructure.geoLookupTitle')} description={AdminI18n.t('settings.infrastructure.geoLookupDescription')} width={SettingRowWidth.AUTO}>
          <Switch checked={this.enabled} onChange={this.onToggle} disabled={!this.loaded || this.busy} />
        </SettingRow>
        <SettingRow theme={theme} title={AdminI18n.t('settings.infrastructure.geoDatabaseTitle')} description={GeoLocationCard.databaseLine(status)} width={SettingRowWidth.AUTO}>
          <div className="fc-settings-group">
            <Button variant={ButtonVariant.SECONDARY} onClick={this.updateNow} isLoading={this.busy} disabled={!this.loaded || !this.status?.enabled} icon={<FrameworkIcons.Refresh size={13} />}>
              {AdminI18n.t('settings.infrastructure.geoUpdateNow')}
            </Button>
          </div>
        </SettingRow>
        <SettingRow theme={theme} title={AdminI18n.t('settings.infrastructure.geoNetworkTitle')} description={GeoLocationCard.databaseLine(status?.network)} width={SettingRowWidth.AUTO} />
        {status?.lastCheckedAt || status?.lastError || source ? (
          <div className="fc-settings-note">
            {status?.lastCheckedAt ? <Hint>{AdminI18n.t('settings.infrastructure.geoLastChecked', { lastCheckedAt: GeoLocationCard.when(status.lastCheckedAt) })}</Hint> : null}
            {status?.lastError ? <Hint variant="error">{AdminI18n.t('settings.infrastructure.geoLastError', { error: String(status.lastError) })}</Hint> : null}
            {source ? <Hint><a href={source.url} target="_blank" rel="noreferrer" className="fc-link">{AdminI18n.t('settings.infrastructure.geoAttribution', { name: source.name, license: source.license })}</a></Hint> : null}
          </div>
        ) : null}
      </Card>
    );
  }
}
