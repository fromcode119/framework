import { ReactNode } from 'react';
import { bound, prop, state } from '@fromcode119/react-class-components';
import { FrameworkIcons } from '@fromcode119/react';
import { AdminComponent } from '@/components/view/admin-component.client';
import { ListCard } from '@/components/ui/view/list-card.client';
import { ListRow } from '@/components/ui/view/list-row.client';
import { Switch } from '@/components/ui/view/switch.client';
import { NotificationType } from '@/components/enums/notification-type.enum';
import { IPluginUpdateReport } from '@/app/settings/updates/interfaces/plugin-update-report.interface';
import { PlatformUpdateView } from '@/app/settings/updates/platform-update-view';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PendingSave } from '@/lib/settings/pending-save';
import { PendingSaves } from '@/lib/settings/pending-saves';

/**
 * What installs by itself: the platform's own versions and those of the marketplace plugins. Both
 * switches are written by the page's one save bar; the line under each says what it does as it stands.
 */
export class AutomaticUpdatesCard extends AdminComponent {
  /** The stored platform switch; undefined where the platform does not update itself. */
  @prop declare platform?: boolean;
  @prop declare onPlatformSaved: () => void;
  /** What the last plugin check did, read with the switch. */
  @prop declare onReport: (report: IPluginUpdateReport | null) => void;

  @state private platformOn = false;
  @state private pluginsOn = false;
  @state private loaded = false;
  @state private report: IPluginUpdateReport | null = null;

  private static readonly PLATFORM = 'framework_auto_update';
  private static readonly PLUGINS = 'plugins_auto_update';
  private static readonly REPORT = 'plugins_auto_update_status';

  private platformPending: PendingSave | null = null;
  private pluginsPending: PendingSave | null = null;

  async componentDidMount(): Promise<void> {
    this.platformOn = this.platform === true;
    this.platformPending = new PendingSave(() => this.platformOn, () => this.savePlatform(), (value) => { this.platformOn = value; });
    this.platformPending.mark();
    this.pluginsPending = new PendingSave(() => this.pluginsOn, () => this.savePlugins(), (value) => { this.pluginsOn = value; });
    await this.load();
  }

  componentDidUpdate(): void {
    PendingSaves.changed();
  }

  componentWillUnmount(): void {
    this.platformPending?.dispose();
    this.pluginsPending?.dispose();
  }

  private async load(): Promise<void> {
    try {
      const settings = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.SETTINGS, { noDedupe: true });
      this.pluginsOn = String(settings?.[AutomaticUpdatesCard.PLUGINS] ?? '') === 'true';
      this.report = settings?.[AutomaticUpdatesCard.REPORT] ?? null;
      this.loaded = true;
      this.pluginsPending?.mark();
      this.onReport(this.report);
    } catch (error: any) {
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('settings.updates.pluginAuto.loadFailed'), error?.message || '');
    }
  }

  @bound private setPlatform(on: boolean): void { this.platformOn = on; }
  @bound private setPlugins(on: boolean): void { this.pluginsOn = on; }

  private async savePlatform(): Promise<void> {
    if (await this.write(AutomaticUpdatesCard.PLATFORM, this.platformOn, this.platformPending)) this.onPlatformSaved();
  }

  private async savePlugins(): Promise<void> {
    await this.write(AutomaticUpdatesCard.PLUGINS, this.pluginsOn, this.pluginsPending);
  }

  private async write(key: string, on: boolean, pending: PendingSave | null): Promise<boolean> {
    try {
      await AdminApi.put(AdminConstants.ENDPOINTS.SYSTEM.SETTINGS, { [key]: on ? 'true' : 'false' });
      return true;
    } catch (error: any) {
      pending?.failed();
      this.runtime.notify.notify(NotificationType.ERROR, AdminI18n.t('settings.updates.selfUpdate.saveFailed'), error?.message || '');
      return false;
    }
  }

  private get pluginsLine(): string {
    if (!this.pluginsOn) return AdminI18n.t('settings.updates.pluginAuto.off');
    if (!this.report?.checkedAt) return AdminI18n.t('settings.updates.pluginAuto.notChecked');
    const at = PlatformUpdateView.when(this.report.checkedAt);
    if (this.report.error) return AdminI18n.t('settings.updates.pluginAuto.unreachable', { at, error: this.report.error });
    return AdminI18n.t('settings.updates.automatic.pluginsOn', { at });
  }

  render(): ReactNode {
    const hasPlatform = this.platform !== undefined;
    if (!hasPlatform && !this.loaded) return null;
    const platform = AdminI18n.t('settings.updates.automatic.platform');
    const plugins = AdminI18n.t('settings.updates.automatic.plugins');
    return (
      <section className="fc-status-rows">
        <h2 className="fc-ext-section fc-ext-section--first">{AdminI18n.t('settings.updates.automatic.title')}</h2>
        <ListCard>
          {hasPlatform ? (
            <ListRow icon={<FrameworkIcons.Package size={16} />} title={platform}
              description={AdminI18n.t(this.platformOn ? 'settings.updates.automatic.platformOn' : 'settings.updates.automatic.platformOff')}
              actions={<Switch checked={this.platformOn} onChange={this.setPlatform} ariaLabel={platform} />} />
          ) : null}
          {this.loaded ? (
            <ListRow icon={<FrameworkIcons.Puzzle size={16} />} title={plugins} description={this.pluginsLine} failed={this.pluginsOn && Boolean(this.report?.error)}
              actions={<Switch checked={this.pluginsOn} onChange={this.setPlugins} ariaLabel={plugins} />} />
          ) : null}
        </ListCard>
      </section>
    );
  }
}
