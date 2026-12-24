import { PluginSuccessionService } from '@core/plugin/services/installation/plugin-succession-service';
import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { Logger } from '@core/logging';
import { MigrationCoordinator } from '@core/management/migration-coordinator';
import { PluginStateService } from '@core/plugin/services/runtime/plugin-state-service';
import { DiscoveryService } from '@core/plugin/services/installation/discovery-service';
import { LifecycleService } from '@core/plugin/services/runtime/lifecycle-service';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { PluginReleaseRollback } from '@core/plugin/services/installation/plugin-release-rollback';

/**
 * PluginDiscoveryCoordinatorService
 *
 * Orchestrates a discovery pass: scans plugins, records errored ones, resolves
 * dependency order, coordinates migrations, and registers each plugin. Extracted
 * from PluginManager to keep that class under the size limit; PluginManager keeps
 * its public discoverPlugins() entry point and delegates here with identical
 * behavior (it mutates the same plugins map passed in by reference).
 */
export class PluginDiscoveryCoordinatorService {
  constructor(
    private logger: Logger,
    private plugins: Map<string, ILoadedPlugin>,
    private registry: PluginStateService,
    private discovery: DiscoveryService,
    private coordinator: MigrationCoordinator,
    private lifecycle: LifecycleService,
    private succession: PluginSuccessionService,
    private releaseRollback: PluginReleaseRollback = new PluginReleaseRollback(logger),
  ) {}

  async discoverPlugins(): Promise<void> {
    const installedState = await this.registry.loadInstalledPluginsState();
    const { discovered, errored } = await this.discovery.discoverPlugins(this.plugins, installedState);

    // Add errored plugins to this.plugins
    for (const error of errored) {
      if (!this.plugins.has(error.manifest.slug)) {
        this.plugins.set(error.manifest.slug, {
          manifest: error.manifest,
          path: error.path,
          state: PluginState.ERROR,
          error: error.error,
          loadFailed: true,
          instanceId: `err-${error.manifest.slug}-${Date.now()}`
        } as any);
      }
    }

    // A renamed plugin's data moves to the new name before any migration or table sync of it runs, so it
    // boots as an update, not a fresh install. (The scanner already left the replaced plugin unstaged.)
    const current = discovered;
    for (const stage of current) await this.succession.adopt(stage.plugin.manifest, stage.path);

    try {
      const sorted = this.discovery.resolveDependencies(current.map(d => d.plugin));
      await this.coordinator.coordinate(sorted.map(p => p.manifest));

      for (const plugin of sorted) {
        const slug = plugin.manifest.slug;
        const stage = current.find(d => d.plugin.manifest.slug === slug);

        if (!stage) {
          this.logger.warn(`Plugin metadata found for ${slug} but path discovery failed.`);
          continue;
        }

        const existing = this.plugins.get(slug);
        if (existing && existing.state !== PluginState.ERROR) {
          continue;
        }

        try {
          await this.registerOrRollBack(plugin, stage.path, installedState);
        } catch (err: any) {
          this.logger.error(`Failed to register plugin "${slug}": ${err.message}`);
          // Mark as errored in the local registry so it shows up in UI. Its approval travels with it: a
          // placeholder with none would read as never approved, and the next install would HOLD it.
          this.plugins.set(slug, {
            manifest: plugin.manifest,
            path: stage.path,
            state: PluginState.ERROR,
            error: err.message,
            loadFailed: true,
            approvedCapabilities: installedState[slug.toLowerCase()]?.approvedCapabilities || [],
            instanceId: `err-reg-${slug}-${Date.now()}`
          } as any);
        }
      }

      // Final default-page materialization pass. The per-plugin pass (in `register`) can run before the
      // collection that OWNS pages is registered, so it skips ("no registered page
      // collection available") and required contract pages (e.g. /courses/:slug/learn, /instructors/:slug)
      // never get created. Running once more here — after EVERY plugin in the boot set is registered and its
      // collections are in the manager — guarantees the pages collection is present so all contracts materialize.
      await this.lifecycle.materializeDefaultPagesFinalPass();

      // One consolidated admin alert for anything held/errored this pass (never mid-loop).
      await this.lifecycle.reportBootPluginHealth();
    } catch (err: any) {
      this.logger.error(`Plugin discovery coordination failed: ${err.message}`);
    }
  }

  /**
   * Registers a plugin; when a version that was just installed cannot start, puts the previous one back
   * and registers that instead — in this same pass, so the plugins after it in dependency order (its
   * dependents) still find it. The operator is told which version was rolled back and why.
   */
  private async registerOrRollBack(plugin: any, pluginPath: string, installedState: Record<string, any>): Promise<void> {
    const slug = plugin.manifest.slug;
    const failedVersion = String(plugin.manifest.version || '');
    try {
      await this.lifecycle.register(plugin, pluginPath);
      PluginReleaseRollback.recordStarted(slug, failedVersion);
      return;
    } catch (error: any) {
      const previousVersion = await this.releaseRollback.restorePrevious(slug, failedVersion, pluginPath);
      if (!previousVersion) throw error;
      const reason = String(error?.message || error);
      this.logger.warn(`Rolled back "${slug}" from v${failedVersion} to v${previousVersion} because v${failedVersion} could not start: ${reason}`);
      this.plugins.delete(slug);
      // An isolated plugin's process still runs the failed code: it is stopped, and starts again on the restored files.
      await this.discovery.releaseLoaded(slug);
      await this.registry.savePluginState(slug, installedState[slug.toLowerCase()]?.state ?? PluginState.INACTIVE, undefined, previousVersion);
      const again = (await this.discovery.discoverPlugins(this.plugins, installedState, slug)).discovered.find((d) => d.plugin.manifest.slug === slug);
      if (!again) throw error;
      await this.lifecycle.register(again.plugin, again.path);
      PluginReleaseRollback.recordStarted(slug, previousVersion);
      await this.registry.writeLog('WARN', `Rolled back "${slug}" from v${failedVersion} to v${previousVersion}: ${reason}`, slug, { event: 'plugin.rolledBack', plugin: slug, from: failedVersion, to: previousVersion, reason });
      await this.lifecycle.approval.notify(PluginReleaseRollback.TEMPLATE, { slug, failedVersion, previousVersion, reason });
    }
  }
}
