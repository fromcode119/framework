import { ButtonVariant } from '@/components/ui/enums/button-variant.enum';
import { ThemeMode } from '@fromcode119/core/client';
import { ChangeEvent, Dispatch, ReactNode, SetStateAction } from 'react';

import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { Card } from '@/components/ui/view/card.client';
import { Button } from '@/components/ui/view/button.client';
import { Input } from '@/components/ui/view/input.client';
import { Select } from '@/components/ui/view/select.client';
import { Switch } from '@/components/ui/view/switch.client';
import { FrameworkIcons } from '@fromcode119/react';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { PlatformSettingLocks } from '@/lib/settings/platform-setting-locks';
import { Explanation } from '@/components/ui/view/explanation.client';
import { SiteClock } from '@/lib/site-clock';
import { TimeFormat, TimeFormatUtils } from '@fromcode119/core/client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { AdminRichText } from '@/components/ui/view/admin-rich-text.client';
import { GeneralSignInCard } from '@/app/settings/general/general-sign-in-card';
import { GeneralServerRenderingCard } from '@/app/settings/general/general-server-rendering-card';

export class GeneralSystemCards extends PureReactor {
  /** Which of these belong to the PLATFORM — asked of the server, never listed here. */
  @prop declare platformLocks: PlatformSettingLocks;
  @prop declare settings: Record<string, any>;
  @prop declare setSettings: Dispatch<SetStateAction<Record<string, any>>>;
  @prop declare theme: ThemeMode;
  @prop declare timezoneOptions: { label: string; value: string }[];
  @prop declare isSendingTelemetryTest: boolean;
  @prop declare onSendTelemetryTest: () => void;

  @bound
  protected changeTimezone(value: string): void {
    this.setSettings((prev) => ({ ...prev, timezone: value }));
  }

  @bound
  protected changeTimeFormat(value: string): void {
    this.setSettings((prev) => ({ ...prev, time_format: value }));
  }

  /** The three clocks, with "follow the language" saying which one it currently resolves to. */
  private get timeFormatOptions(): { label: string; value: string }[] {
    const language = SiteClock.siteLanguage();
    const followed = TimeFormatUtils.languageUses12Hour(language) ? AdminI18n.t('settings.general.clock12') : AdminI18n.t('settings.general.clock24');
    return [
      { value: TimeFormat.LOCALE.value, label: language
        ? AdminI18n.t('settings.general.followTheSiteLanguageNamed', { language, followed })
        : AdminI18n.t('settings.general.followTheSiteLanguage', { followed }) },
      { value: TimeFormat.H24.value, label: `${AdminI18n.t('settings.general.clock24')} (16:02)` },
      { value: TimeFormat.H12.value, label: `${AdminI18n.t('settings.general.clock12')} (4:02 PM)` },
    ];
  }

  @bound
  protected changeNotificationEmail(e: ChangeEvent<HTMLInputElement>): void {
    const notification_email = e.target.value;
    this.setSettings((prev) => ({ ...prev, notification_email }));
  }

  @bound
  protected changeNotificationEmailCc(e: ChangeEvent<HTMLInputElement>): void {
    const notification_email_cc = e.target.value;
    this.setSettings((prev) => ({ ...prev, notification_email_cc }));
  }

  private shown(key: string): boolean {
    return this.platformLocks.shown(key);
  }

  /** A card with no rows in this scope is not an empty card — it is not rendered at all. */
  private anyShown(...keys: string[]): boolean {
    return keys.some((key) => this.shown(key));
  }

  @bound
  protected changeSiteEnvironment(value: string): void {
    this.setSettings((prev) => ({ ...prev, site_environment: value }));
  }

  @bound
  protected changeSiteSearchIndexing(val: boolean): void {
    this.setSettings((prev) => ({ ...prev, site_search_indexing: val }));
  }

  /**
   * The single-site twin of a site's Environment and "Visible to" — on a deployment with sites each
   * site carries both on its own page, so this card is not rendered there.
   */
  private renderSiteCard(): ReactNode {
    if (!this.platformLocks.isSingleSite()) return null;
    const { settings, theme } = this;
    return (
      <Card title={AdminI18n.t('settings.general.site')} description={AdminI18n.t('settings.general.siteCardDescription')}>
        <SettingRow
          theme={theme}
          title={AdminI18n.t('sites.environment')}
          description={AdminI18n.t('settings.general.siteEnvironmentDescription')}
          explanation={(
            <Explanation>
              <p>{AdminI18n.t('settings.general.siteEnvironmentProduction')}</p>
              <p>{AdminI18n.t('settings.general.siteEnvironmentNonProduction')}</p>
            </Explanation>
          )}
        >
          <Select
            value={settings.site_environment}
            onChange={this.changeSiteEnvironment}
            options={[
              { value: 'production', label: AdminI18n.t('sites.productionEmailPaymentsAndShipments') },
              { value: 'non-production', label: AdminI18n.t('sites.nonProductionNothingLeavesThis') },
            ]}
            theme={theme}
            className="fc-settings-short"
            triggerClassName="font-medium rounded-xl"
          />
        </SettingRow>
        <SettingRow
          theme={theme}
          title={AdminI18n.t('settings.general.siteSearchIndexing')}
          description={AdminI18n.t('settings.general.siteSearchIndexingDescription')}
          explanation={(
            <Explanation>
              <p><AdminRichText k="settings.general.siteSearchIndexingOff" /></p>
            </Explanation>
          )}
        >
          <Switch
            checked={settings.site_search_indexing}
            onChange={this.changeSiteSearchIndexing}
          />
        </SettingRow>
      </Card>
    );
  }

  @bound
  protected changeAdminSearchIndexing(val: boolean): void {
    this.setSettings((prev) => ({ ...prev, admin_search_indexing: val }));
  }

  @bound
  protected changeEmailNotifications(val: boolean): void {
    this.setSettings((prev) => ({ ...prev, email_notifications: val }));
  }

  render(): ReactNode {
    const settings = this.settings;
    const theme = this.theme;
    return (
      <>
        {this.shown('timezone') && (
          <Card title={AdminI18n.t('settings.general.regionalDefaults')} description={AdminI18n.t('settings.general.regionalDefaultsCardDescription')}>
            <SettingRow
              theme={theme}
              settingKey="timezone"
              title={AdminI18n.t('settings.general.systemTimezone')}
              description={AdminI18n.t('settings.general.theDefaultTimezoneForContent')}
            >
              <Select
                value={settings.timezone}
                onChange={this.changeTimezone}
                options={this.timezoneOptions}
                placeholder={AdminI18n.t('settings.general.selectSystemTimezone')}
                searchable
                theme={theme}
                className="fc-settings-short"
                triggerClassName="font-medium rounded-xl"
              />
            </SettingRow>
            {this.shown('time_format') && (
              <SettingRow
                theme={theme}
                settingKey="time_format"
                title={AdminI18n.t('settings.general.timeFormat')}
                description={AdminI18n.t('settings.general.12Or24HourClock')}
              >
                <Select
                  value={TimeFormat.resolve(settings.time_format).value}
                  onChange={this.changeTimeFormat}
                  options={this.timeFormatOptions}
                  theme={theme}
                  className="fc-settings-short"
                  triggerClassName="font-medium rounded-xl"
                />
              </SettingRow>
            )}
          </Card>
        )}

        {this.anyShown('notification_email', 'notification_email_cc', 'email_notifications') && (
          <Card title={AdminI18n.t('settings.general.notifications')} description={AdminI18n.t('settings.general.notificationsCardDescription')}>
            {this.shown('notification_email') && (
              <SettingRow
                theme={theme}
                settingKey="notification_email"
                title={AdminI18n.t('settings.general.notificationEmail')}
                description={AdminI18n.t('settings.general.singleSystemWideDestinationFor')}
              >
                <Input
                  value={settings.notification_email}
                  onChange={this.changeNotificationEmail}
                  className="fc-settings-short"
                  placeholder="hello@example.com"
                />
              </SettingRow>
            )}

            {this.shown('notification_email_cc') && (
              <SettingRow
                theme={theme}
                settingKey="notification_email_cc"
                title={AdminI18n.t('settings.general.notificationCcEmails')}
                description={AdminI18n.t('settings.general.optionalGlobalCcRecipientsSeparate')}
              >
                <Input
                  value={settings.notification_email_cc}
                  onChange={this.changeNotificationEmailCc}
                  className="fc-settings-short"
                  placeholder="ops@example.com, sales@example.com"
                />
              </SettingRow>
            )}

            {this.shown('email_notifications') && (
              <SettingRow
                theme={theme}
                settingKey="email_notifications"
                title={AdminI18n.t('settings.general.emailTelemetry')}
                description={AdminI18n.t('settings.general.receiveCriticalSystemAlertsAnd')}
              >
                <div className="fc-settings-group">
                  <Switch
                    checked={settings.email_notifications}
                    onChange={this.changeEmailNotifications}
                  />
                  <Button
                    variant={ButtonVariant.SECONDARY}
                    onClick={this.onSendTelemetryTest}
                    isLoading={this.isSendingTelemetryTest}
                    icon={<FrameworkIcons.Mail size={13} />}
                  >
                    {AdminI18n.t('settings.general.sendTest')}
                  </Button>
                </div>
              </SettingRow>
            )}
          </Card>
        )}

        {this.renderSiteCard()}

        <GeneralServerRenderingCard platformLocks={this.platformLocks} settings={settings} setSettings={this.setSettings} theme={theme} />

        {this.shown('admin_search_indexing') && (
          <Card title={AdminI18n.t('settings.general.searchEngines')} description={AdminI18n.t('settings.general.searchEnginesCardDescription')}>
            <SettingRow
              theme={theme}
              title={AdminI18n.t('settings.general.indexPlatformHosts')}
              description={<AdminRichText k="settings.general.indexPlatformHostsDescription" />}
              explanation={(
                <Explanation>
                  <p><AdminRichText k="settings.general.indexNotStorefronts" /></p>
                  <p><AdminRichText k="settings.general.indexOff" /></p>
                  <p><AdminRichText k="settings.general.indexOn" /></p>
                  <p>{AdminI18n.t('settings.general.offByDefaultTheLogin')}</p>
                </Explanation>
              )}
            >
              <Switch
                checked={settings.admin_search_indexing}
                onChange={this.changeAdminSearchIndexing}
              />
            </SettingRow>
          </Card>
        )}

        <GeneralSignInCard platformLocks={this.platformLocks} settings={settings} setSettings={this.setSettings} theme={theme} />
      </>
    );
  }
}
