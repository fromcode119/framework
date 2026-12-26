import { PluginManager } from '@fromcode119/core';
import { PluginInstallOperationService } from '@api/services/plugin-install-operation-service';
import { PluginsChangedSignal } from '@api/services/plugins-changed-signal';
import { IPluginInstallOperationState } from '@api/services/interfaces/plugin-install-operation-state.interface';

/** One plugin installed or updated from the marketplace as a tracked operation: pressed now, or queued earlier. */
export class PluginMarketplaceInstallOperation {
  static start(manager: Pick<PluginManager, 'installOrUpdateFromMarketplace'>, slug: string, version: string, id?: string): IPluginInstallOperationState {
    return PluginInstallOperationService.getInstance().start(slug, 'marketplace install', async (progressReporter) => {
      await PluginsChangedSignal.around(slug, () => manager.installOrUpdateFromMarketplace(slug, {
        enable: true,
        progressReporter,
        version: version || undefined,
      }));
    }, id);
  }
}
