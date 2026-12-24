import { IPluginInstallProgressReporter } from '@core/plugin/interfaces/plugin-install-progress-reporter.interface';
import { PluginCoreHoldSummary } from '@core/plugin/services/runtime/plugin-core-hold-summary';

/**
 * The last word of an update-all batch. Updates held back for the core travel on it as ONE summary, so
 * the console says "update the core to X" once instead of repeating it per plugin, and never calls the
 * batch "all up to date" while newer versions are waiting. Failures that sat beside landed or held
 * updates travel on it too, so a partly failed batch is not reported as a plain success.
 */
export class PluginBatchEndReport {
  static report(
    outcome: { updated: string[]; failed: { slug: string; error: string }[]; held: { slug: string; required: string }[]; running: string; restarting: boolean },
    reporter?: IPluginInstallProgressReporter,
  ): void {
    if (!reporter) return;
    const { updated, failed, running } = outcome;
    const heldForCore = PluginCoreHoldSummary.from(outcome.held, running) ?? undefined;
    const failedUpdates = failed.length ? failed : undefined;
    const count = updated.length;
    if (count && outcome.restarting) {
      reporter({ phase: 'restart-required', message: `All ${count} update(s) installed — restarting the API for the plugin(s) that run inside it...`, messageKey: 'allUpdatesRestarting', messageParams: { count }, pluginSlug: 'all', heldForCore, failedUpdates, updatedSlugs: updated });
    } else if (count) {
      reporter({ phase: 'completed', message: `All ${count} update(s) installed; each plugin's process was replaced in place.`, messageKey: 'allUpdatesReplaced', messageParams: { count }, pluginSlug: 'all', heldForCore, failedUpdates, updatedSlugs: updated });
    } else if (heldForCore) {
      const held = heldForCore.slugs.length;
      reporter({ phase: 'held-for-core', message: `${held} update(s) need core ${heldForCore.required} or newer; this installation runs ${running}. Update the core first.`, messageKey: 'updatesHeldForCore', messageParams: { count: held, required: heldForCore.required, running }, pluginSlug: 'all', heldForCore, failedUpdates, updatedSlugs: updated });
    } else if (!failed.length) {
      reporter({ phase: 'completed', message: 'Every installed plugin is already at its latest marketplace version.', messageKey: 'allUpToDate', pluginSlug: 'all', updatedSlugs: updated });
    }
  }
}
