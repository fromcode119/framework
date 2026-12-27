import { ThemeMode, SystemConstants } from '@fromcode119/core/client';
import { ReactNode, SetStateAction } from 'react';
import { SettingsPageScope } from '@/lib/settings/settings-page-scope';

import { PureReactor, prop } from '@fromcode119/react-class-components';
import { Card } from '@/components/ui/view/card.client';
import { SettingNumberRow } from '@/app/settings/security/setting-number-row';
import { SettingSwitchRow } from '@/app/settings/security/setting-switch-row';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

export class AccountDefenseCard extends PureReactor {
  declare props: Pick<AccountDefenseCard, 'settings' | 'setSettings' | 'theme' | 'scope'>;

  @prop declare settings: Record<string, string>;
  @prop declare setSettings: (update: SetStateAction<Record<string, string>>) => void;
  @prop declare theme: ThemeMode;
  @prop declare scope?: SettingsPageScope;

  render(): ReactNode {
    return (
      <Card title={AdminI18n.t('settings.security.accountDefense')}>
        <SettingNumberRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={SystemConstants.META_KEY.AUTH_SESSION_DURATION}
          title={AdminI18n.t('settings.security.loginSessionDurationMinutes')}
          description={AdminI18n.t('settings.security.howLongAUserStays')}
          min={15}
          max={43200}
        />

        <SettingNumberRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={SystemConstants.META_KEY.APP_SESSION_DURATION}
          title={AdminI18n.t('settings.security.appSessionDurationMinutes')}
          description={AdminI18n.t('settings.security.appSessionDurationHelp')}
          placeholder={this.settings[SystemConstants.META_KEY.AUTH_SESSION_DURATION] ?? ''}
          min={15}
          max={525600}
        />

        <SettingSwitchRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={SystemConstants.META_KEY.TWO_FACTOR_ENABLED}
          title={AdminI18n.t('settings.security.twoFactorSecurity')}
          description={AdminI18n.t('settings.security.addAnExtraLayerOf')}
        />

        <SettingSwitchRow
          theme={this.theme}
          scope={this.scope}
          settings={this.settings}
          setSettings={this.setSettings}
          settingKey={SystemConstants.META_KEY.AUTH_SECURITY_NOTIFICATIONS}
          title={AdminI18n.t('settings.security.securityNotificationEmails')}
          description={AdminI18n.t('settings.security.emailTheAccountOwnerWhen')}
        />
      </Card>
    );
  }
}
