import { ThemeMode, SystemConstants } from '@fromcode119/core/client';
import { ChangeEvent, ReactNode, SetStateAction } from 'react';

import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { Card } from '@/components/ui/view/card.client';
import { Input } from '@/components/ui/view/input.client';
import { TextArea } from '@/components/ui/view/text-area.client';
import { FieldSize } from '@/components/ui/enums/field-size.enum';
import { SettingsPageScope } from '@/lib/settings/settings-page-scope';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { SettingNumberRow } from '@/app/settings/security/setting-number-row';
import { SettingSwitchRow } from '@/app/settings/security/setting-switch-row';
import { SettingListRow } from '@/app/settings/security/setting-list-row';
import { SettingListSeparator } from '@/app/settings/security/enums/setting-list-separator.enum';
import { CountryCatalog } from '@/components/collection/fields/country-catalog';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * What the gateway does in front of the sites (`GatewayChallenge`). "Under attack" sends every visitor
 * through a browser check the gateway serves itself, so it works whatever state the site is in; the
 * exempt paths keep apps and payment webhooks working. Saving pushes the change to the gateway.
 */
export class EdgeProtectionCard extends PureReactor {
  declare props: Pick<EdgeProtectionCard, 'settings' | 'setSettings' | 'theme' | 'scope'>;

  @prop declare settings: Record<string, string>;
  @prop declare setSettings: (update: SetStateAction<Record<string, string>>) => void;
  @prop declare theme: ThemeMode;
  @prop declare scope?: SettingsPageScope;

  @bound
  setTitle(event: ChangeEvent<HTMLInputElement>): void {
    this.set(SystemConstants.META_KEY.EDGE_CHALLENGE_TITLE, event.target.value);
  }

  @bound
  setMessage(event: ChangeEvent<HTMLTextAreaElement>): void {
    this.set(SystemConstants.META_KEY.EDGE_CHALLENGE_MESSAGE, event.target.value);
  }

  @bound
  setBusyTitle(event: ChangeEvent<HTMLInputElement>): void {
    this.set(SystemConstants.META_KEY.EDGE_BUSY_TITLE, event.target.value);
  }

  @bound
  setBusyMessage(event: ChangeEvent<HTMLTextAreaElement>): void {
    this.set(SystemConstants.META_KEY.EDGE_BUSY_MESSAGE, event.target.value);
  }

  private set(key: string, value: string): void {
    this.setSettings((prev) => ({ ...prev, [key]: value }));
  }

  render(): ReactNode {
    const keys = SystemConstants.META_KEY;
    const countries = CountryCatalog.options();
    return (
      <Card title={AdminI18n.t('settings.security.edgeProtection')}>
        <SettingSwitchRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_UNDER_ATTACK}
          title={AdminI18n.t('settings.security.underAttackMode')}
          description={AdminI18n.t('settings.security.underAttackModeHelp')}
        />

        <SettingListRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_BLOCKED_COUNTRIES}
          separator={SettingListSeparator.COMMA}
          title={AdminI18n.t('settings.security.blockedCountries')}
          description={AdminI18n.t('settings.security.blockedCountriesHelp')}
          options={countries}
          uppercase
          placeholder={AdminI18n.t('settings.security.noCountries')}
        />

        <SettingListRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_CHALLENGED_COUNTRIES}
          separator={SettingListSeparator.COMMA}
          title={AdminI18n.t('settings.security.challengedCountries')}
          description={AdminI18n.t('settings.security.challengedCountriesHelp')}
          options={countries}
          uppercase
          placeholder={AdminI18n.t('settings.security.noCountries')}
        />

        <SettingListRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_BLOCKED_ADDRESSES}
          separator={SettingListSeparator.LINE}
          title={AdminI18n.t('settings.security.blockedAddresses')}
          description={AdminI18n.t('settings.security.blockedAddressesHelp')}
        />

        <SettingSwitchRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_BLOCK_ATTACK_PATTERNS}
          title={AdminI18n.t('settings.security.blockAttackPatterns')}
          description={AdminI18n.t('settings.security.blockAttackPatternsHelp')}
        />

        <SettingListRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_BLOCKED_PATHS}
          separator={SettingListSeparator.LINE}
          title={AdminI18n.t('settings.security.blockedPaths')}
          description={AdminI18n.t('settings.security.blockedPathsHelp')}
        />

        <SettingListRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_BLOCKED_USER_AGENTS}
          separator={SettingListSeparator.LINE}
          title={AdminI18n.t('settings.security.blockedTools')}
          description={AdminI18n.t('settings.security.blockedToolsHelp')}
        />

        <SettingNumberRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_SCANNER_BAN_AFTER}
          title={AdminI18n.t('settings.security.stopScannerAfter')}
          description={AdminI18n.t('settings.security.stopScannerAfterHelp')}
          min={0}
          max={1000}
        />

        <SettingNumberRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_SCANNER_BAN_MINUTES}
          title={AdminI18n.t('settings.security.stopScannerMinutes')}
          description={AdminI18n.t('settings.security.stopScannerMinutesHelp')}
          min={0}
          max={43200}
        />

        <SettingNumberRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_RATE_LIMIT_PER_MINUTE}
          title={AdminI18n.t('settings.security.visitorRequestsPerMinute')}
          description={AdminI18n.t('settings.security.visitorRequestsPerMinuteHelp')}
          min={0}
          max={1000000}
        />

        <SettingNumberRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_CHALLENGE_CLEARANCE_MINUTES}
          title={AdminI18n.t('settings.security.browserCheckValidMinutes')}
          description={AdminI18n.t('settings.security.browserCheckValidMinutesHelp')}
          min={5}
          max={43200}
        />

        <SettingListRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={keys.EDGE_CHALLENGE_EXEMPT_PATHS}
          separator={SettingListSeparator.LINE}
          title={AdminI18n.t('settings.security.browserCheckExemptPaths')}
          description={AdminI18n.t('settings.security.browserCheckExemptPathsHelp')}
        />

        {(!this.scope || this.scope.shows(keys.EDGE_CHALLENGE_TITLE)) && <SettingRow
          theme={this.theme}
          title={AdminI18n.t('settings.security.browserCheckPageTitle')}
          description={AdminI18n.t('settings.security.browserCheckPageTitleHelp')}
          wide
        >
          <Input className="w-full max-w-3xl" value={this.settings[keys.EDGE_CHALLENGE_TITLE] ?? ''} onChange={this.setTitle} />
        </SettingRow>}

        {(!this.scope || this.scope.shows(keys.EDGE_CHALLENGE_MESSAGE)) && <SettingRow
          theme={this.theme}
          title={AdminI18n.t('settings.security.browserCheckPageMessage')}
          description={AdminI18n.t('settings.security.browserCheckPageMessageHelp')}
          wide
        >
          <TextArea className="w-full max-w-3xl" size={FieldSize.MD} value={this.settings[keys.EDGE_CHALLENGE_MESSAGE] ?? ''} onChange={this.setMessage} />
        </SettingRow>}

        {(!this.scope || this.scope.shows(keys.EDGE_BUSY_TITLE)) && <SettingRow
          theme={this.theme}
          title={AdminI18n.t('settings.security.busyPageTitle')}
          description={AdminI18n.t('settings.security.busyPageHelp')}
          wide
        >
          <Input className="w-full max-w-3xl" value={this.settings[keys.EDGE_BUSY_TITLE] ?? ''} onChange={this.setBusyTitle} />
        </SettingRow>}

        {(!this.scope || this.scope.shows(keys.EDGE_BUSY_MESSAGE)) && <SettingRow
          theme={this.theme}
          title={AdminI18n.t('settings.security.busyPageMessage')}
          wide
        >
          <TextArea className="w-full max-w-3xl" size={FieldSize.MD} value={this.settings[keys.EDGE_BUSY_MESSAGE] ?? ''} onChange={this.setBusyMessage} />
        </SettingRow>}
      </Card>
    );
  }
}
