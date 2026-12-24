import { ReactNode } from 'react';
import { PureReactor, prop } from '@fromcode119/react-class-components';
import { SignupFieldMode, ThemeMode } from '@fromcode119/core/client';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { Select } from '@/components/ui/view/select.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/** One extra field of the sign-up form: not asked, optional or required. */
export class GeneralSignupFieldRow extends PureReactor {
  @prop declare theme: ThemeMode;
  @prop declare settingKey: string;
  @prop declare title: string;
  @prop declare value: unknown;
  @prop declare disabled: boolean;
  @prop declare onChange: (value: string) => void;

  render(): ReactNode {
    return (
      <SettingRow settingKey={this.settingKey} theme={this.theme} title={this.title} description={AdminI18n.t('settings.general.signupFieldDescription')}>
        <Select
          value={SignupFieldMode.of(this.value)}
          onChange={this.onChange}
          options={[
            { value: SignupFieldMode.OFF, label: AdminI18n.t('settings.general.signupFieldOff') },
            { value: SignupFieldMode.OPTIONAL, label: AdminI18n.t('settings.general.signupFieldOptional') },
            { value: SignupFieldMode.REQUIRED, label: AdminI18n.t('settings.general.signupFieldRequired') },
          ]}
          theme={this.theme}
          className="fc-settings-short"
          disabled={this.disabled}
        />
      </SettingRow>
    );
  }
}
