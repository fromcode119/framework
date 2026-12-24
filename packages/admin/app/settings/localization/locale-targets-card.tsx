import { ThemeMode } from '@fromcode119/core/client';
import { Dispatch, ReactNode, SetStateAction } from 'react';

import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { Card } from '@/components/ui/view/card.client';
import { Select } from '@/components/ui/view/select.client';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { DefaultLocaleOnlyPaths, LocaleUrlStrategy } from '@fromcode119/core/client';
import { ChipInputField } from '@/components/ui/view/chip-input-field.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

export class LocaleTargetsCard extends PureReactor {
  @prop declare theme: ThemeMode;
  @prop declare localeSelectOptions: { value: string; label: string }[];
  @prop declare defaultLocale: string;
  @prop declare setDefaultLocale: (value: string) => void;
  @prop declare adminDefaultLocale: string;
  @prop declare setAdminDefaultLocale: (value: string) => void;
  @prop declare frontendDefaultLocale: string;
  @prop declare setFrontendDefaultLocale: (value: string) => void;
  @prop declare localeUrlStrategy: LocaleUrlStrategy;
  @prop declare setLocaleUrlStrategy: Dispatch<SetStateAction<LocaleUrlStrategy>>;
  @prop declare defaultLocaleOnlyPaths: string;
  @prop declare setDefaultLocaleOnlyPaths: (value: string) => void;

  @bound
  protected onLocaleUrlStrategyChange(value: string): void {
    this.setLocaleUrlStrategy(LocaleUrlStrategy.resolve(value));
  }

  @bound
  protected onDefaultLocaleOnlyPathsChange(next: string[]): void {
    this.setDefaultLocaleOnlyPaths(DefaultLocaleOnlyPaths.parse(next.join(',')).join(','));
  }

  render(): ReactNode {
    return (
      <Card title={AdminI18n.t('settings.localization.defaultLocaleTargets')}>
        <SettingRow
          theme={this.theme}
          settingKey="default_locale"
          title={AdminI18n.t('settings.localization.systemDefaultLocale')}
          description={AdminI18n.t('settings.localization.primaryLocaleUsedBySystem')}
        >
          <Select
            value={this.defaultLocale}
            onChange={this.setDefaultLocale}
            options={this.localeSelectOptions}
            placeholder={AdminI18n.t('settings.localization.selectSystemLocale')}
            searchable={false}
            theme={this.theme}
            className="fc-settings-short"
          />
        </SettingRow>

        <SettingRow
          theme={this.theme}
          settingKey="admin_default_locale"
          title={AdminI18n.t('settings.localization.adminDefaultLocale')}
          description={AdminI18n.t('settings.localization.defaultLanguageUsedByThe')}
        >
          <Select
            value={this.adminDefaultLocale}
            onChange={this.setAdminDefaultLocale}
            options={this.localeSelectOptions}
            placeholder={AdminI18n.t('settings.localization.selectAdminLocale')}
            searchable={false}
            theme={this.theme}
            className="fc-settings-short"
          />
        </SettingRow>

        <SettingRow
          theme={this.theme}
          settingKey="frontend_default_locale"
          title={AdminI18n.t('settings.localization.frontendDefaultLocale')}
          description={AdminI18n.t('settings.localization.defaultLanguageUsedByFrontend')}
        >
          <Select
            value={this.frontendDefaultLocale}
            onChange={this.setFrontendDefaultLocale}
            options={this.localeSelectOptions}
            placeholder={AdminI18n.t('settings.localization.selectFrontendLocale')}
            searchable={false}
            theme={this.theme}
            className="fc-settings-short"
          />
        </SettingRow>

        <SettingRow
          theme={this.theme}
          settingKey="locale_url_strategy"
          title={AdminI18n.t('settings.localization.localeUrlStrategy')}
          description={AdminI18n.t('settings.localization.chooseLocaleRoutingStyleLocale')}
        >
          <Select
            value={this.localeUrlStrategy.value}
            onChange={this.onLocaleUrlStrategyChange}
            options={[
              { value: 'query', label: AdminI18n.t('settings.localization.queryParameterLocaleBg') },
              { value: 'path', label: AdminI18n.t('settings.localization.pathPrefixBg') },
              { value: 'none', label: AdminI18n.t('settings.localization.noLocaleInUrl') }
            ]}
            placeholder={AdminI18n.t('settings.localization.selectLocaleUrlStrategy')}
            searchable={false}
            theme={this.theme}
            className="fc-settings-short"
          />
        </SettingRow>

        <SettingRow
          theme={this.theme}
          settingKey="default_locale_only_paths"
          title={AdminI18n.t('settings.localization.defaultLocaleOnlyPaths')}
          description={AdminI18n.t('settings.localization.defaultLocaleOnlyPathsDescription')}
        >
          <ChipInputField
            value={DefaultLocaleOnlyPaths.parse(this.defaultLocaleOnlyPaths)}
            onChange={this.onDefaultLocaleOnlyPathsChange}
            field={{ admin: { placeholder: '/blog' } }}
          />
        </SettingRow>
      </Card>
    );
  }
}
