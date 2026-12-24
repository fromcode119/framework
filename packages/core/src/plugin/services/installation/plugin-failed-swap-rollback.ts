import { Logger } from '@core/logging';
import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { IPluginManifest } from '@core/plugin/interfaces/plugin-manifest.interface';
import { PluginReleaseRollback } from '@core/plugin/services/installation/plugin-release-rollback';
import { PluginStateService } from '@core/plugin/services/runtime/plugin-state-service';

/**
 * An isolated plugin's process could not start on the files an update put in place. The previous files
 * go back and its process is started on them again, so the running plugin — and everything depending on
 * it — never goes down for a release that cannot start. The failure is still thrown: the update did not
 * happen, and the admins are told which version was rolled back and why.
 */
export class PluginFailedSwapRollback {
  constructor(
    private readonly logger: Logger,
    private readonly registry: PluginStateService,
    private readonly reloadHost: (slug: string, manifest: IPluginManifest) => Promise<boolean>,
    private readonly notify: (data: Record<string, unknown>) => Promise<void>,
  ) {}

  async run(slug: string, pluginPath: string, manifest: IPluginManifest, previousManifest: IPluginManifest, plugin: ILoadedPlugin, error: unknown): Promise<never> {
    plugin.manifest = previousManifest;
    const reason = String((error as Error)?.message || error);
    const restored = await new PluginReleaseRollback(this.logger).restorePrevious(slug, String(manifest.version || ''), pluginPath);
    if (!restored) throw error;
    await this.registry.savePluginState(slug, plugin.state, undefined, restored);
    await this.reloadHost(slug, previousManifest);
    const message = `Rolled back "${slug}" from v${manifest.version} to v${restored} because v${manifest.version} could not start: ${reason}`;
    this.logger.warn(message);
    await this.registry.writeLog('WARN', message, slug, { event: 'plugin.rolledBack', plugin: slug, from: String(manifest.version), to: restored, reason });
    await this.notify({ slug, failedVersion: manifest.version, previousVersion: restored, reason });
    throw new Error(message);
  }
}
