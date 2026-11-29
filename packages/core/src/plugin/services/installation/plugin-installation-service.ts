import { BackupSectionKey } from '@core/management/enums/backup-section-key.enum';
import * as fs from 'fs';
import * as path from 'path';
import { BackupService } from '@core/management/backup-service';
import { Logger } from '@core/logging';
import { MigrationManager } from '@core/database/migration-manager';
import { DiscoveryService } from '@core/plugin/services/installation/discovery-service';
import { MarketplaceCatalogService } from '@core/marketplace/marketplace-catalog-service';
import { VersionComparisonService } from '@core/services/version-comparison-service';
import type { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import type { IPluginManifest } from '@core/plugin/interfaces/plugin-manifest.interface';
import type { IDatabaseManager } from '@core/interfaces/database-manager.interface';
import { PluginMigrationRunner } from '@core/plugin/services/installation/plugin-migration-runner';
import type { IPluginInstallProgressReporter } from '@core/plugin/interfaces/plugin-install-progress-reporter.interface';
import { PluginStateService } from '@core/plugin/services/runtime/plugin-state-service';
import { PluginRuntimeRestartService } from '@core/plugin/services/runtime/plugin-runtime-restart-service';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { PluginPackageLayout } from '@core/plugin/plugin-package-layout';
import { InstalledPluginManifestService } from '@core/plugin/services/installation/installed-plugin-manifest-service';
import { PluginConsentRequiredError } from '@core/plugin/consent/plugin-consent-required-error';
import { PluginInstallRollback } from '@core/plugin/services/installation/plugin-install-rollback';
import { PluginReleaseRollback } from '@core/plugin/services/installation/plugin-release-rollback';
import { PluginCoreCompatibility } from '@core/plugin/services/runtime/plugin-core-compatibility';
import { PluginCoreIncompatibleError } from '@core/plugin/services/installation/plugin-core-incompatible-error';

export class PluginInstallationService {
  constructor(
    private readonly logger: Logger,
    private readonly marketplace: MarketplaceCatalogService,
    private readonly discovery: DiscoveryService,
    private readonly migrationManager: MigrationManager,
    private readonly registry: PluginStateService,
    private readonly runtimeRestart: PluginRuntimeRestartService,
    private readonly plugins: Map<string, ILoadedPlugin>,
    private readonly pluginsRoot: string,
    private readonly discoverPlugins: () => Promise<void>,
    private readonly enablePlugin: (slug: string) => Promise<void>,
    /** T5: swap an isolated plugin's process for one running the new files; false when it runs in the api process. */
    private readonly reloadHost: (slug: string, manifest: IPluginManifest) => Promise<boolean> = async () => false,
    /** After a hot update of an active plugin: sync its tables and create the default pages it requires. */
    private readonly refreshActivePlugin: (slug: string) => Promise<void> = async () => undefined,
    /** Each plugin's migrations run on ITS schema proxy, never the owner connection. Fails closed. */
    private readonly migrationDatabaseFor: (manifest: IPluginManifest) => IDatabaseManager = (manifest) => {
      throw new Error(`No migration database was provided, so the migrations of "${manifest.slug}" cannot run.`);
    },
    /** New files ask for more than was approved: stop and hold it for approval. True when held (PluginApprovalGate). */
    private readonly holdIfUnapproved: (slug: string, manifest: IPluginManifest) => Promise<boolean> = async () => false,
    /** A renamed plugin takes over its old name's data before its first migration (PluginSuccessionService). */
    private readonly adoptPredecessors: (manifest: IPluginManifest, pluginPath: string) => Promise<unknown> = async () => undefined,
    /** The core version this installation runs. Lazy by default to keep the engine out of the module graph (no cycle). */
    private readonly coreVersion: () => string | Promise<string> = async () => (await import('@core/management/system-update-service')).SystemUpdateService.installedVersion(),
    /** Tells the admins a release was rolled back (PluginReleaseRollback.TEMPLATE). */
    private readonly notifyRolledBack: (data: Record<string, unknown>) => Promise<void> = async () => undefined,
  ) {
    this.migrations = new PluginMigrationRunner(migrationManager, migrationDatabaseFor);
    this.rollback = new PluginInstallRollback(pluginsRoot, logger);
  }

  private readonly migrations: PluginMigrationRunner;
  private readonly rollback: PluginInstallRollback;

  /** Set when a replaced plugin could NOT be reloaded in place (shared) and a deferred api restart is owed. */
  private restartOwed = false;

  async installOrUpdateFromMarketplace(
    slug: string,
    options: { enable?: boolean; progressReporter?: IPluginInstallProgressReporter; version?: string; deferRestart?: boolean } = {},
  ): Promise<IPluginManifest> {
    const startedAt = Date.now();
    const pkg = await this.marketplace.getPluginInfo(slug, options.version);
    if (!pkg) {
      throw new Error(`Plugin "${slug}"${options.version ? ` v${options.version}` : ''} not found in marketplace.`);
    }

    // Refuse a version this installation's core cannot run BEFORE anything is backed up or downloaded,
    // so the working version keeps running. A plugin whose UI imports something a newer core added would
    // otherwise install and then fail to load its whole bundle (plugin auto-update outran the core).
    const compatibility = PluginCoreCompatibility.check({ engines: pkg.engines }, String(await this.coreVersion()));
    if (!compatibility.ok) {
      throw new PluginCoreIncompatibleError(slug, compatibility, PluginCoreCompatibility.message(slug, compatibility));
    }

    options.progressReporter?.({ phase: 'resolving-marketplace-package', message: `Checking marketplace package for "${slug}"...`, messageKey: 'checkingMarketplacePackage', messageParams: { pluginSlug: slug }, pluginSlug: slug });

    if (pkg.dependencies && Object.keys(pkg.dependencies).length > 0) {
      options.progressReporter?.({ phase: 'dependencies-ready', message: `Required dependencies: ${Object.keys(pkg.dependencies).join(', ')}`, messageKey: 'requiredDependencies', messageParams: { dependencies: Object.keys(pkg.dependencies).join(', ') }, pluginSlug: slug });
    }

    const existing = this.plugins.get(slug);
    if (existing?.path) {
      this.logger.info(`Creating backup for ${slug} before update...`);
      options.progressReporter?.({ phase: 'creating-backup', message: `Creating backup for "${slug}" before update...`, messageKey: 'creatingBackup', messageParams: { pluginSlug: slug }, pluginSlug: slug });
      await BackupService.create(slug, existing.path, BackupSectionKey.PLUGINS);
    }

    const manifest = await this.marketplace.downloadAndInstall(slug, new Set(), options.progressReporter, options.version);
    await this.finalizeInstalledPlugin(manifest.slug, {
      enable: options.enable ?? existing?.state === PluginState.ACTIVE,
      progressReporter: options.progressReporter,
      deferRestart: options.deferRestart,
      startedAt,
    });
    return manifest;
  }

  async installUploadedPluginArchive(
    filePath: string,
    options: { enable?: boolean; progressReporter?: IPluginInstallProgressReporter } = {},
  ): Promise<IPluginManifest> {
    options.progressReporter?.({ phase: 'extracting-package', message: 'Extracting uploaded plugin package...', messageKey: 'extractingUpload', pluginSlug: 'upload' });

    const startedAt = Date.now();
    const manifest = await this.discovery.installFromZip(filePath);
    await this.finalizeInstalledPlugin(manifest.slug, { ...options, startedAt });
    return manifest;
  }

  /**
   * Installs a plugin from a package directory, then finalises it exactly as an archive install does
   * — migrations, state, discovery, enable — so a plugin does not only work when it arrived as a zip.
   */
  async installPluginDirectory(
    packageDir: string,
    options: { enable?: boolean; progressReporter?: IPluginInstallProgressReporter } = {},
  ): Promise<IPluginManifest> {
    options.progressReporter?.({ phase: 'extracting-package', message: 'Installing built plugin package...', messageKey: 'installingBuild', pluginSlug: 'build' });

    const startedAt = Date.now();
    const manifest = await this.discovery.installFromDirectory(packageDir);
    await this.finalizeInstalledPlugin(manifest.slug, { ...options, startedAt });
    return manifest;
  }

  /**
   * Updates every installed plugin the marketplace has a NEWER version of, then schedules ONE
   * runtime restart at the end instead of one per plugin. A failure is reported and skipped;
   * the rest of the batch still lands, and the single restart still covers what was replaced.
   */
  async updateAllFromMarketplace(
    options: { progressReporter?: IPluginInstallProgressReporter } = {},
  ): Promise<{ updated: string[]; failed: { slug: string; error: string }[]; heldForCore: { slug: string; version: string; required: string }[] }> {
    const catalog = await this.marketplace.fetchCatalog();
    const newer = (catalog || []).filter((entry) => {
      const installed = this.plugins.get(entry.slug);
      return Boolean(installed && VersionComparisonService.isGreater(entry.version, installed.manifest?.version));
    });
    // A version that was rolled back because it could not start is not installed again by itself; the
    // next release is. (Installing it by hand still works — that is the operator's own call.)
    for (const entry of newer.filter((candidate) => PluginReleaseRollback.isRejected(candidate.slug, candidate.version))) {
      this.logger.warn(`Update for "${entry.slug}" to v${entry.version} skipped: that version was rolled back because it could not start.`);
    }
    newer.splice(0, newer.length, ...newer.filter((candidate) => !PluginReleaseRollback.isRejected(candidate.slug, candidate.version)));

    // Leave behind every newer version this core cannot run: taking it would replace the working plugin
    // with one whose bundle fails to load. The operator updates the core, then these land on the next run.
    const running = String(await this.coreVersion());
    const updates: typeof newer = [];
    const heldForCore: { slug: string; version: string; required: string }[] = [];
    for (const entry of newer) {
      const compatibility = PluginCoreCompatibility.check({ engines: entry.engines }, running);
      if (compatibility.ok) updates.push(entry);
      else heldForCore.push({ slug: entry.slug, version: entry.version, required: compatibility.required || '' });
    }
    for (const held of heldForCore) {
      this.logger.warn(`Update for "${held.slug}" to v${held.version} held back: it needs core ${held.required}, this installation runs ${running}.`);
      options.progressReporter?.({ phase: 'plugin-held', message: `${held.slug} v${held.version} needs core ${held.required} — held back until the core is updated.`, messageKey: 'pluginUpdateHeldForCore', messageParams: { pluginSlug: held.slug, version: held.version, required: held.required }, pluginSlug: held.slug });
    }

    const updated: string[] = [];
    const failed: { slug: string; error: string }[] = [];

    if (!updates.length) {
      options.progressReporter?.({ phase: 'completed', message: 'Every installed plugin is already at its latest marketplace version.', messageKey: 'allUpToDate', pluginSlug: 'all' });
      return { updated, failed, heldForCore };
    }

    for (const [index, entry] of updates.entries()) {
      // Shown VERBATIM as the live progress label — lead with the countdown (7, 6, 5…).
      const remaining = updates.length - index;
      options.progressReporter?.({ phase: 'updating-plugin', message: `${remaining} update${remaining === 1 ? '' : 's'} remaining — updating ${entry.slug} to v${entry.version}...`, messageKey: 'updatingPlugin', messageParams: { remaining, pluginSlug: entry.slug, version: entry.version }, pluginSlug: entry.slug });
      try {
        await this.installOrUpdateFromMarketplace(entry.slug, {
          progressReporter: options.progressReporter,
          version: entry.version,
          deferRestart: true,
        });
        updated.push(entry.slug);
      } catch (error) {
        failed.push({ slug: entry.slug, error: (error as Error).message });
        options.progressReporter?.({ phase: 'plugin-failed', message: `Update failed for ${entry.slug}: ${(error as Error).message} — continuing with the rest.`, messageKey: 'pluginUpdateFailed', messageParams: { pluginSlug: entry.slug, error: String((error as Error).message) }, pluginSlug: entry.slug });
      }
    }

    if (updated.length && this.restartOwed) {
      this.restartOwed = false;
      options.progressReporter?.({ phase: 'restart-required', message: `All ${updated.length} update(s) installed — restarting the API for the plugin(s) that run inside it...`, messageKey: 'allUpdatesRestarting', messageParams: { count: updated.length }, pluginSlug: 'all' });
      this.runtimeRestart.scheduleRestart(`Batch update replaced ${updated.length} plugin(s).`);
    } else if (updated.length) {
      options.progressReporter?.({ phase: 'completed', message: `All ${updated.length} update(s) installed; each plugin's process was replaced in place.`, messageKey: 'allUpdatesReplaced', messageParams: { count: updated.length }, pluginSlug: 'all' });
    }

    return { updated, failed, heldForCore };
  }

  /**
   * The plugin's process could not start on the new files. The previous files go back and its process
   * is started on them again, so the running plugin — and everything depending on it — never goes down
   * for a release that cannot start. The failure is still thrown: the update did not happen.
   */
  private async rollBackFailedSwap(slug: string, pluginPath: string, manifest: IPluginManifest, previousManifest: IPluginManifest, plugin: ILoadedPlugin, error: unknown): Promise<never> {
    plugin.manifest = previousManifest;
    const reason = String((error as Error)?.message || error);
    const restored = await new PluginReleaseRollback(this.logger).restorePrevious(slug, String(manifest.version || ''), pluginPath);
    if (!restored) throw error;
    await this.registry.setPluginVersion(slug, restored);
    await this.reloadHost(slug, previousManifest);
    const message = `Rolled back "${slug}" from v${manifest.version} to v${restored} because v${manifest.version} could not start: ${reason}`;
    this.logger.warn(message);
    await this.registry.writeLog('WARN', message, slug);
    await this.notifyRolledBack({ slug, failedVersion: manifest.version, previousVersion: restored, reason });
    throw new Error(message);
  }

  async finalizeInstalledPlugin(
    slug: string,
    options: { enable?: boolean; progressReporter?: IPluginInstallProgressReporter; deferRestart?: boolean; startedAt?: number } = {},
  ): Promise<void> {
    const existingPlugin = this.plugins.get(slug);
    const manifestPath = path.join(this.pluginsRoot, slug, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      throw new Error(`Installed plugin manifest not found for "${slug}".`);
    }

    const pluginPath = path.dirname(manifestPath);
    // Same normalization InstalledPluginManifestService gives the boot scanner: category/version,
    // lowercased slug, ownerTenantId stamped from the directory rather than the manifest's own.
    const manifest = InstalledPluginManifestService.read(pluginPath);

    await this.adoptPredecessors(manifest, pluginPath);
    // Given the install's start, a failed migration puts the files this install replaced back.
    const migrate = () => this.migrations.run(slug, pluginPath, manifest, options.progressReporter, !existingPlugin);
    await (options.startedAt === undefined ? migrate() : this.rollback.runOrRestore(slug, options.startedAt, migrate));

    // Fills `ui.*` in from what landed on disk — see PR #110. Runs AFTER the plugin's migrations:
    // resolve() also backfills `manifest.migrations` from an on-disk dist/migrations dir when
    // undeclared, which would run every plugin's migrations on first install if it ran first.
    PluginPackageLayout.resolve(pluginPath, manifest);

    if (existingPlugin && existingPlugin.state !== PluginState.ERROR) {
      // A hot install/update used to revert the operator's saved sandbox limits and plugin settings
      // to the shipped defaults — apply the same rules the boot scanner already does.
      const persistedState = (await this.registry.loadInstalledPluginsState())[slug.toLowerCase()];
      InstalledPluginManifestService.applyPersistedSandbox(manifest, persistedState, existingPlugin.manifest?.sandbox);
      InstalledPluginManifestService.carryRuntimeState(manifest, existingPlugin);

      const desiredState = options.enable === true
        ? PluginState.ACTIVE
        : options.enable === false
          ? PluginState.INACTIVE
          : existingPlugin.state;

      await this.registry.savePluginState(slug, desiredState, existingPlugin.approvedCapabilities, manifest.version);
      const held = await this.holdIfUnapproved(slug, manifest);

      // T5: an isolated plugin is its own process — swapped live; one inside the api process needs a restart.
      // The new process registers as it starts, checked against THIS manifest (`platform` routes): set it first.
      const previousManifest = existingPlugin.manifest;
      existingPlugin.manifest = manifest;
      if (await this.reloadHost(slug, manifest).catch((error) => this.rollBackFailedSwap(slug, pluginPath, manifest, previousManifest, existingPlugin, error))) {
        // Sync tables + default pages now: a release adding a field or a required page otherwise waits for a boot.
        if (desiredState === PluginState.ACTIVE && !held) await this.refreshActivePlugin(slug);
        options.progressReporter?.({ phase: 'plugin-reloaded', message: `Plugin "${slug}" was replaced and its process restarted on the new code. No API restart needed.`, messageKey: 'pluginReloaded', messageParams: { pluginSlug: slug }, pluginSlug: slug });
        return;
      }

      existingPlugin.manifest = previousManifest; // still the old code until the api restarts
      if (options.deferRestart) {
        this.restartOwed = true;
        // A batch driver restarts ONCE at the end; restarting here would abort the rest of the batch.
        options.progressReporter?.({ phase: 'plugin-replaced', message: `Plugin "${slug}" was replaced. Restart deferred to the end of the batch.`, messageKey: 'pluginReplacedDeferred', messageParams: { pluginSlug: slug }, pluginSlug: slug });
        return;
      }

      options.progressReporter?.({ phase: 'restart-required', message: `Plugin "${slug}" was replaced. Scheduling API restart so the new runtime code is loaded.`, messageKey: 'pluginReplacedRestarting', messageParams: { pluginSlug: slug }, pluginSlug: slug });

      this.runtimeRestart.scheduleRestart(`Plugin "${slug}" was replaced on disk.`);
      return;
    }

    // A plugin in ERROR keeps its old-code process: swap it onto the new files first, under the NEW
    // manifest — checked against the old one, a release adding a capability could never be loaded.
    if (existingPlugin?.state === PluginState.ERROR) {
      existingPlugin.manifest = manifest;
      if (await this.holdIfUnapproved(slug, manifest)) {
        options.progressReporter?.({ phase: 'completed', message: `Plugin "${slug}" waits for approval of its changed capabilities.`, messageKey: 'awaitingCapabilityApproval', messageParams: { pluginSlug: slug }, pluginSlug: slug });
        return;
      }
      await this.reloadHost(slug, manifest);
    }
    options.progressReporter?.({ phase: 'refreshing-plugin-registry', message: `Refreshing plugin registry for "${slug}"...`, messageKey: 'refreshingRegistry', messageParams: { pluginSlug: slug }, pluginSlug: slug });
    await this.discoverPlugins();

    if (options.enable) {
      options.progressReporter?.({ phase: 'enabling-plugin', message: `Activating "${slug}"...`, messageKey: 'activating', messageParams: { pluginSlug: slug }, pluginSlug: slug });
      // A plugin that asks for anything is installed, not run, until an admin approves it.
      await this.enablePlugin(slug).catch(async (error) => {
        if (!PluginConsentRequiredError.is(error)) throw error;
        await this.holdIfUnapproved(slug, manifest);
      });
    }

    options.progressReporter?.({ phase: 'completed', message: `Plugin "${slug}" is ready.`, messageKey: 'ready', messageParams: { pluginSlug: slug }, pluginSlug: slug });
  }
}
