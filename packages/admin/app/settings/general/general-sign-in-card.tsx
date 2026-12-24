import { RouteConstants, ThemeMode } from '@fromcode119/core/client';
import { GeneralSignupMediaRow } from '@/app/settings/general/general-signup-media-row';
import { GeneralSignupFieldRow } from '@/app/settings/general/general-signup-field-row';
import { Dispatch, ReactNode, SetStateAction } from 'react';
import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { Card } from '@/components/ui/view/card.client';
import { Switch } from '@/components/ui/view/switch.client';
import { Input } from '@/components/ui/view/input.client';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { PlatformSettingLocks } from '@/lib/settings/platform-setting-locks';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Who may sign in and sign up, on the website and in the apps the site serves, and whether an app may
 * start someone without an account. A switch that depends on another is off and disabled while that
 * one is off.
 */
export class GeneralSignInCard extends PureReactor {
  @prop declare platformLocks: PlatformSettingLocks;
  @prop declare settings: Record<string, any>;
  @prop declare setSettings: Dispatch<SetStateAction<Record<string, any>>>;
  @prop declare theme: ThemeMode;

  private shown(key: string): boolean {
    return this.platformLocks.shown(key);
  }

  private anyShown(...keys: string[]): boolean {
    return keys.some((key) => this.shown(key));
  }

  @bound
  protected changeFrontendAuthEnabled(val: boolean): void {
    this.setSettings((prev) => ({
      ...prev,
      frontend_auth_enabled: val,
      frontend_registration_enabled: val ? prev.frontend_registration_enabled : false
    }));
  }

  @bound
  protected changeFrontendRegistrationEnabled(val: boolean): void {
    this.setSettings((prev) => ({ ...prev, frontend_registration_enabled: val }));
  }

  @bound
  protected changeSignupPagePath(e: { target: { value: string } }): void {
    const signup_page_path = e.target.value;
    this.setSettings((prev) => ({ ...prev, signup_page_path }));
  }

  @bound
  protected changeSignupPhoneField(signup_phone_field: string): void {
    this.setSettings((prev) => ({ ...prev, signup_phone_field }));
  }

  @bound
  protected changeSignupBirthDateField(signup_birth_date_field: string): void {
    this.setSettings((prev) => ({ ...prev, signup_birth_date_field }));
  }

  @bound
  protected changeSignupPageLogo(signup_page_logo: string): void {
    this.setSettings((prev) => ({ ...prev, signup_page_logo }));
  }

  @bound
  protected changeSignupPageImages(signup_page_images: string): void {
    this.setSettings((prev) => ({ ...prev, signup_page_images }));
  }

  @bound
  protected changeAppAuthEnabled(val: boolean): void {
    this.setSettings((prev) => ({ ...prev, app_auth_enabled: val, app_registration_enabled: val ? prev.app_registration_enabled : false, app_anonymous_enabled: val ? prev.app_anonymous_enabled : false }));
  }

  @bound
  protected changeAppRegistrationEnabled(val: boolean): void {
    this.setSettings((prev) => ({ ...prev, app_registration_enabled: val, app_anonymous_enabled: val ? prev.app_anonymous_enabled : false }));
  }

  @bound
  protected changeAppAnonymousEnabled(val: boolean): void {
    this.setSettings((prev) => ({ ...prev, app_anonymous_enabled: val }));
  }

  @bound
  protected changeAccountSectionOrder(e: { target: { value: string } }): void {
    const account_section_order = e.target.value;
    this.setSettings((prev) => ({ ...prev, account_section_order }));
  }

  @bound
  protected changeAccountSectionsHidden(e: { target: { value: string } }): void {
    const account_sections_hidden = e.target.value;
    this.setSettings((prev) => ({ ...prev, account_sections_hidden }));
  }

  render(): ReactNode {
    const settings = this.settings;
    const theme = this.theme;
    return (
      <>
        {this.anyShown('frontend_auth_enabled', 'frontend_registration_enabled', 'signup_page_path', 'signup_phone_field', 'signup_birth_date_field', 'signup_page_logo', 'signup_page_images', 'app_auth_enabled', 'app_registration_enabled', 'app_anonymous_enabled', 'account_section_order') && (
          <Card title={AdminI18n.t('settings.general.frontendAuth')} description={AdminI18n.t('settings.general.frontendAuthCardDescription')}>
            {this.shown('frontend_auth_enabled') && (
              <SettingRow
                theme={theme}
                settingKey="frontend_auth_enabled"
                title={AdminI18n.t('settings.general.frontendAuthentication')}
                description={AdminI18n.t('settings.general.enablePublicCustomerAuthenticationRoutes')}
              >
                <Switch
                  checked={settings.frontend_auth_enabled}
                  onChange={this.changeFrontendAuthEnabled}
                />
              </SettingRow>
            )}

            {this.shown('frontend_registration_enabled') && (
              <SettingRow
                theme={theme}
                settingKey="frontend_registration_enabled"
                title={AdminI18n.t('settings.general.frontendRegistration')}
                description={AdminI18n.t('settings.general.allowNewCustomerSelfRegistration')}
              >
                <Switch
                  checked={settings.frontend_registration_enabled}
                  onChange={this.changeFrontendRegistrationEnabled}
                  disabled={!settings.frontend_auth_enabled}
                />
              </SettingRow>
            )}

            {this.shown('signup_page_path') && (
              <SettingRow
                theme={theme}
                settingKey="signup_page_path"
                title={AdminI18n.t('settings.general.signupPagePath')}
                description={AdminI18n.t('settings.general.signupPagePathDescription')}
              >
                <Input
                  value={settings.signup_page_path}
                  onChange={this.changeSignupPagePath}
                  className="fc-settings-short"
                  placeholder={RouteConstants.SEGMENTS.REGISTER}
                  disabled={!settings.frontend_auth_enabled || !settings.frontend_registration_enabled}
                />
              </SettingRow>
            )}

            {this.shown('signup_phone_field') && (
              <GeneralSignupFieldRow theme={theme} settingKey="signup_phone_field" title={AdminI18n.t('settings.general.signupPhoneField')} value={settings.signup_phone_field} onChange={this.changeSignupPhoneField} disabled={!settings.frontend_auth_enabled || !settings.frontend_registration_enabled} />
            )}
            {this.shown('signup_birth_date_field') && (
              <GeneralSignupFieldRow theme={theme} settingKey="signup_birth_date_field" title={AdminI18n.t('settings.general.signupBirthDateField')} value={settings.signup_birth_date_field} onChange={this.changeSignupBirthDateField} disabled={!settings.frontend_auth_enabled || !settings.frontend_registration_enabled} />
            )}

            {this.shown('signup_page_logo') && (
              <GeneralSignupMediaRow theme={theme} title={AdminI18n.t('settings.general.signupPageLogo')} description={AdminI18n.t('settings.general.signupPageLogoDescription')} value={settings.signup_page_logo} hasMany={false} onChange={this.changeSignupPageLogo} />
            )}

            {this.shown('signup_page_images') && (
              <GeneralSignupMediaRow theme={theme} title={AdminI18n.t('settings.general.signupPageImages')} description={AdminI18n.t('settings.general.signupPageImagesDescription')} value={settings.signup_page_images} hasMany={true} onChange={this.changeSignupPageImages} />
            )}

            {this.shown('app_auth_enabled') && (
              <SettingRow
                theme={theme}
                settingKey="app_auth_enabled"
                title={AdminI18n.t('settings.general.appAuthentication')}
                description={AdminI18n.t('settings.general.enableAppAuthenticationRoutes')}
              >
                <Switch
                  checked={settings.app_auth_enabled}
                  onChange={this.changeAppAuthEnabled}
                />
              </SettingRow>
            )}

            {this.shown('app_registration_enabled') && (
              <SettingRow
                theme={theme}
                settingKey="app_registration_enabled"
                title={AdminI18n.t('settings.general.appRegistration')}
                description={AdminI18n.t('settings.general.allowNewCustomerAppRegistration')}
              >
                <Switch
                  checked={settings.app_registration_enabled}
                  onChange={this.changeAppRegistrationEnabled}
                  disabled={!settings.app_auth_enabled}
                />
              </SettingRow>
            )}

            {this.shown('app_anonymous_enabled') && (
              <SettingRow
                theme={theme}
                settingKey="app_anonymous_enabled"
                title={AdminI18n.t('settings.general.appAnonymous')}
                description={AdminI18n.t('settings.general.appAnonymousDescription')}
              >
                <Switch
                  checked={settings.app_anonymous_enabled}
                  onChange={this.changeAppAnonymousEnabled}
                  disabled={!settings.app_auth_enabled || !settings.app_registration_enabled}
                />
              </SettingRow>
            )}

            {this.shown('account_section_order') && (
              <SettingRow
                theme={theme}
                settingKey="account_section_order"
                title={AdminI18n.t('settings.general.accountSectionOrder')}
                description={AdminI18n.t('settings.general.accountSectionOrderDescription')}
              >
                <Input
                  value={settings.account_section_order}
                  onChange={this.changeAccountSectionOrder}
                  className="fc-settings-short"
                  placeholder={AdminI18n.t('settings.general.accountSectionOrderPlaceholder')}
                />
              </SettingRow>
            )}

            {this.shown('account_sections_hidden') && (
              <SettingRow
                theme={theme}
                title={AdminI18n.t('settings.general.accountSectionsHidden')}
                description={AdminI18n.t('settings.general.accountSectionsHiddenDescription')}
              >
                <Input
                  value={settings.account_sections_hidden}
                  onChange={this.changeAccountSectionsHidden}
                  className="fc-settings-short"
                  placeholder={AdminI18n.t('settings.general.accountSectionsHiddenPlaceholder')}
                />
              </SettingRow>
            )}
          </Card>
        )}
      </>
    );
  }
}
