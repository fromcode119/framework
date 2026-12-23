import { ReactNode } from 'react';
import { PureReactor, prop, state } from '@fromcode119/react-class-components';
import { Loader } from '@/components/ui/view/loader.client';
import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { PluginAssetLoaderService } from '@/app/services/plugin-asset-loader-service';
import { IAdminPluginMetadata } from '@/app/interfaces/admin-plugin-metadata.interface';

/**
 * Holds a route's answer until the plugin has said which screens it brings.
 *
 * A plugin's screens register when its own bundle runs, a moment after the console knows the plugin is
 * active. Answered in between, an address with a screen of its own opened as "Collection not found" or
 * as the plugin's plain record list, and was swapped for the real screen under the reader's eyes.
 */
export class PluginScreensGate extends PureReactor {
  @prop declare plugin?: IAdminPluginMetadata;
  @prop declare children: ReactNode;
  @state settled = false;

  private mounted = false;

  componentDidMount(): void {
    this.mounted = true;
    this.follow();
  }

  componentDidUpdate(previous: { plugin?: IAdminPluginMetadata }): void {
    if (previous.plugin?.ui?.entryUrl !== this.plugin?.ui?.entryUrl) this.follow();
  }

  componentWillUnmount(): void {
    this.mounted = false;
  }

  private follow(): void {
    const { plugin } = this;
    void PluginAssetLoaderService.whenSettled(plugin).then(() => {
      if (this.mounted && plugin === this.plugin) this.settled = true;
    });
  }

  render(): ReactNode {
    if (this.settled || PluginAssetLoaderService.isSettled(this.plugin)) return this.children;
    return (
      <div className="flex-1 flex items-center justify-center">
        <Loader label={AdminI18n.t('common.loading')} />
      </div>
    );
  }
}
