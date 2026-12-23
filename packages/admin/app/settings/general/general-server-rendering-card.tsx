import { SystemConstants } from '@fromcode119/core/client';
import { Dispatch, ReactNode, SetStateAction } from 'react';
import { prop, state, bound } from '@fromcode119/react-class-components';
import { AdminComponent } from '@/components/view/admin-component.client';
import { Card } from '@/components/ui/view/card.client';
import { Select } from '@/components/ui/view/select.client';
import { SettingRow } from '@/components/ui/view/setting-row.client';
import { PlatformSettingLocks } from '@/lib/settings/platform-setting-locks';
import { AdminApi } from '@/lib/api';
import { AdminConstants } from '@/lib/constants/admin.constants';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { NativeRendererStatusText } from '@/app/settings/general/native-renderer-status-text';
import { NativeRendererLine } from '@/app/settings/general/interfaces/native-renderer-line.interface';
import { NativeRendererView } from '@/app/settings/general/interfaces/native-renderer-view.interface';

/**
 * Which renderer draws this site's pages on the server (`ssr_renderer`). A site with no value of its own
 * renders natively (Node only as the fallback), the setting's declared default, and the control says so by showing it.
 *
 * Under it, what the storefront found when it tried the native renderer (lyite.js) on this site, read from the
 * storefront itself: whether lyite.js can run the site's theme and plugins — and if not, what it cannot run,
 * because then Node keeps drawing the pages whatever the setting says — and how native pages compared with Node's.
 */
export class GeneralServerRenderingCard extends AdminComponent {
  @prop declare platformLocks: PlatformSettingLocks;
  @prop declare settings: Record<string, any>;
  @prop declare setSettings: Dispatch<SetStateAction<Record<string, any>>>;

  @state status: NativeRendererView | null = null;

  async componentDidMount(): Promise<void> {
    if (!this.platformLocks.shown('ssr_renderer')) return;
    try {
      this.status = await AdminApi.get(AdminConstants.ENDPOINTS.SYSTEM.NATIVE_RENDERER, { noDedupe: true });
    } catch (err: any) {
      this.status = { error: String(err?.message || err) };
    }
  }

  @bound
  protected changeRenderer(value: string): void {
    this.setSettings((prev) => ({ ...prev, ssr_renderer: value }));
  }

  private renderLine(line: NativeRendererLine): ReactNode {
    return <p key={line.key} className={`text-xs font-medium fc-tone-${line.tone.value}`}>{AdminI18n.t(line.key, line.vars)}</p>;
  }

  private renderStatus(): ReactNode {
    const status = NativeRendererStatusText.describe(this.status, (iso) => (iso ? new Date(iso).toLocaleString(AdminI18n.locale) : ''));
    return (
      <SettingRow
        theme={this.theme}
        title={AdminI18n.t('settings.general.nativeStatus')}
        description={AdminI18n.t('settings.general.nativeStatusDescription')}
        stacked
      >
        <div className="flex flex-col gap-2 w-full min-w-0">
          {this.renderLine(status.verdict)}
          {status.problems.length > 0 && (
            <pre className="fc-size-xs leading-relaxed font-mono rounded-xl p-3 overflow-x-auto bg-black/5 dark:bg-white/5 max-h-72">
              {status.problems.join('\n')}
              {status.moreProblems > 0 ? `\n${AdminI18n.t('settings.general.nativeStatusMore', { count: status.moreProblems })}` : ''}
            </pre>
          )}
          {status.details.map((line) => this.renderLine(line))}
        </div>
      </SettingRow>
    );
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
            value={settings.ssr_renderer || SystemConstants.SSR_RENDERER_DEFAULT}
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
        {this.renderStatus()}
      </Card>
    );
  }
}
