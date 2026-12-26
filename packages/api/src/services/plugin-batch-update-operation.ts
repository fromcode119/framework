import { IPluginInstallProgressReporter, PluginManager } from '@fromcode119/core';
import { PluginInstallOperationService } from '@api/services/plugin-install-operation-service';
import { PluginsChangedSignal } from '@api/services/plugins-changed-signal';
import { IPluginBatchOutcome } from '@api/services/interfaces/plugin-batch-outcome.interface';
import { IPluginInstallOperationState } from '@api/services/interfaces/plugin-install-operation-state.interface';

/**
 * Every available plugin update as ONE tracked operation, whoever asked for it: the button in the console
 * or the hourly check. Both report their steps the same way, so the console shows both the same way.
 */
export class PluginBatchUpdateOperation {
  /** `outcome` is what landed and what did not, also when every update failed; it rejects when the batch could not run. */
  static start(manager: Pick<PluginManager, 'updateAllFromMarketplace'>, kind: string, id?: string): { operation: IPluginInstallOperationState; outcome: Promise<IPluginBatchOutcome> } {
    let work!: Promise<IPluginBatchOutcome>;
    let started!: () => void;
    const begun = new Promise<void>((resolve) => { started = resolve; });
    const operation = PluginInstallOperationService.getInstance().start('all', kind, async (progressReporter: IPluginInstallProgressReporter) => {
      work = PluginsChangedSignal.around('', () => manager.updateAllFromMarketplace({ progressReporter }));
      started();
      const result = await work;
      if (result.failed.length && !result.updated.length && !result.heldForCore?.length) { // held is not failed
        throw new Error(`Every update failed: ${result.failed.map((f) => `${f.slug} (${f.error})`).join('; ')}`);
      }
    }, id);
    return { operation, outcome: begun.then(() => work) };
  }
}
