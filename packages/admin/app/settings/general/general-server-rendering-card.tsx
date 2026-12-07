import { ThemeMode, SystemConstants } from '@fromcode119/core/client';
import { Dispatch, ReactNode, SetStateAction } from 'react';
import { PureReactor, prop, bound } from '@fromcode119/react-class-components';
import { Card } from '@/components/ui/view/card.client';
import { Select } from '@/components/ui/view/select.client';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { PlatformSettingLocks } from '@/lib/settings/platform-setting-locks';
import { AdminI18n } from '@/lib/i18n/admin-i18n';

/**
 * Which renderer draws this site's pages on the server (`ssr_renderer`). A site with no value of its own
 * renders with Node, the setting's declared default, and the control says so by showing it.
 */
export class GeneralServerRenderingCard extends PureReactor {
  @prop declare platformLocks: PlatformSettingLocks;
  @prop declare settings: Record<string, any>;
  @prop declare setSettings: Dispatch<SetStateAction<Record<string, any>>>;
  @prop declare theme: ThemeMode;

  @bound
  protected changeRenderer(value: string): void {
    this.setSettings((prev) => ({ ...prev, ssr_renderer: value }));
  }

  render(): ReactNode {
    if (!this.platformLocks.shown('ssr_renderer')) return null;
    const { settings, theme } = this;
    return (
      <Card title={AdminI18n.t('settings.general.serverRendering')} description={AdminI18n.t('settings.general.serverRenderingCardDescription')}>
        <SettingRow
          theme={theme}
          title={AdminI18n.t('settings.general.serverRenderer')}
          description={AdminI18n.t('settings.general.serverRendererDescription')}
        >
          <Select
            value={settings.ssr_renderer || SystemConstants.SSR_RENDERER_NODE}
            onChange={this.changeRenderer}
            options={[
              { value: SystemConstants.SSR_RENDERER_NODE, label: AdminI18n.t('settings.general.serverRendererNode') },
              { value: SystemConstants.SSR_RENDERER_COMPARE, label: AdminI18n.t('settings.general.serverRendererCompare') },
              { value: SystemConstants.SSR_RENDERER_NATIVE, label: AdminI18n.t('settings.general.serverRendererNative') },
            ]}
            theme={theme}
            className="fc-settings-short"
            triggerClassName="font-medium rounded-xl"
          />
        </SettingRow>
      </Card>
    );
  }
}
