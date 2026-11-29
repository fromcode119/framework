import { PluginUpdateApproval } from '@core/plugin/services/installation/plugin-update-approval';
import { PluginReleaseRollback } from '@core/plugin/services/installation/plugin-release-rollback';
import { PluginSuccessionService } from '@core/plugin/services/installation/plugin-succession-service';
import { ProjectPaths } from '@core/config/paths';
import { MarketplaceCatalogService } from '@core/marketplace/marketplace-catalog-service';
import { CoreExtensionManager } from '@core/extensions/extension-manager';
import { MigrationManager } from '@core/database/migration-manager';
import { MigrationCoordinator } from '@core/management/migration-coordinator';
import { RuntimeService } from '@core/plugin/services/runtime/runtime-service';
import { PluginStateService } from '@core/plugin/services/runtime/plugin-state-service';
import { DiscoveryService } from '@core/plugin/services/installation/discovery-service';
import { AdminMetadataService } from '@core/plugin/services/admin/admin-metadata-service';
import { LifecycleService } from '@core/plugin/services/runtime/lifecycle-service';
import { WorkflowService } from '@core/plugin/services/workflow-service';
import { PluginTelemetryService } from '@core/plugin/services/health/plugin-telemetry-service';
import { PluginScaffoldService } from '@core/plugin/services/installation/plugin-scaffold-service';
import { PluginAdminRuntimeService } from '@core/plugin/services/admin/plugin-admin-runtime-service';
import { PluginInstallationService } from '@core/plugin/services/installation/plugin-installation-service';
import { PluginSchemaDatabaseProxy } from '@core/plugin/context/plugin-schema-database-proxy';
import type { IDatabaseManager } from '@core/interfaces/database-manager.interface';
import { PluginRuntimeStateService } from '@core/plugin/services/runtime/plugin-runtime-state-service';
import { PluginRuntimeRestartService } from '@core/plugin/services/runtime/plugin-runtime-restart-service';
import { PluginManagerInitService } from '@core/plugin/services/runtime/plugin-manager-init-service';
import { PluginDiscoveryCoordinatorService } from '@core/plugin/services/installation/plugin-discovery-coordinator-service';
import { PluginManagerShutdownService } from '@core/plugin/services/runtime/plugin-manager-shutdown-service';
import { PluginExtensionArchiveInstaller } from '@core/plugin/services/installation/plugin-extension-archive-installer';
import type { IPluginManagerServiceBundle } from '@core/plugin/services/interfaces/plugin-manager-service-bundle.interface';

/**
 * PluginManagerServiceFactory
 *
 * Builds the graph of refactored PluginManager collaborator services. Extracted
 * from PluginManager's constructor to keep that class under the size limit; the
 * manager calls build(this) (after its primitive fields are set) and assigns the
 * returned bundle to its fields. Wiring and ordering are identical to before.
 */
export class PluginManagerServiceFactory {
  static build(
    manager: any,
    deps: {
      migrationManager: MigrationManager;
      coordinator: MigrationCoordinator;
      workflow: WorkflowService;
    },
  ): IPluginManagerServiceBundle {
    const runtime = new RuntimeService(manager.projectRoot);
    const registry = new PluginStateService(manager.db);
    const discovery = new DiscoveryService(manager.pluginsRoot, manager.projectRoot, manager.pluginHosts);
    const marketplace = new MarketplaceCatalogService(discovery);
    const admin = new AdminMetadataService();
    const lifecycle = new LifecycleService(manager, registry, discovery, manager.schemaManager);
    // A new version asking for more than was approved waits for the approval; the one that runs keeps running.
    const updateApproval = new PluginUpdateApproval(manager.plugins, manager.db, lifecycle.approval, manager.logger);
    discovery.beforeReplace = (manifest, contentDir) => updateApproval.checkBeforeReplace(manifest, contentDir);
    // A renamed plugin takes over its old name's data; a running plugin of the old name is stopped first, unrecorded.
    const succession = new PluginSuccessionService(manager.schemaDb, async (slug: string) => {
      await lifecycle.disable(slug, { persistState: false, ignoreDependents: true });
      await manager.pluginHosts?.stop(slug);
      manager.plugins.delete(slug);
    });
    const adminRuntime = new PluginAdminRuntimeService(
      manager.logger,
      manager.db,
      admin,
      lifecycle,
      runtime,
      manager.security,
      manager.plugins,
      manager.registeredCollections,
      manager.pluginHosts,
    );
    const runtimeState = new PluginRuntimeStateService(
      manager.logger,
      manager.db,
      registry,
      manager.plugins,
      manager.headInjections,
      manager.registeredCollections,
      manager.pluginSettings,
    );
    const installation = new PluginInstallationService(
      manager.logger,
      marketplace,
      discovery,
      deps.migrationManager,
      registry,
      new PluginRuntimeRestartService(manager.logger),
      manager.plugins,
      manager.pluginsRoot,
      () => manager.discoverPlugins(),
      (slug: string) => manager.enable(slug),
      (slug: string, manifest) => manager.pluginHosts.reload(slug, manifest as unknown as Record<string, unknown>),
      (slug: string) => lifecycle.refreshAfterHotUpdate(slug),
      (manifest) => PluginSchemaDatabaseProxy.create({ manifest }, manager) as IDatabaseManager,
      (slug: string, manifest) => lifecycle.approval.holdIfUnapproved(slug, manifest),
      (manifest, pluginPath: string) => succession.adopt(manifest, pluginPath),
      undefined,
      (data) => lifecycle.approval.notify(PluginReleaseRollback.TEMPLATE, data),
    );

    // Telemetry & scaffold services (email getter deferred so integrations are ready)
    const telemetry = new PluginTelemetryService(manager.db, () => manager.email, manager.integrations);
    const scaffold = new PluginScaffoldService(
      manager.logger,
      (slug: string) => manager.plugins.has(slug),
      () => manager.discoverPlugins(),
      (slug: string) => manager.enable(slug),
    );

    // Initialize Core Extension System
    const packagesRoot = ProjectPaths.getPackagesDir();
    const extensions = new CoreExtensionManager(manager.db, packagesRoot, manager.logger);

    const bootstrap = new PluginManagerInitService(
      manager,
      manager.logger,
      manager.db,
      deps.migrationManager,
      deps.coordinator,
      deps.workflow,
    );
    const discoveryCoordinator = new PluginDiscoveryCoordinatorService(
      manager.logger,
      manager.plugins,
      registry,
      discovery,
      deps.coordinator,
      lifecycle,
      succession,
    );
    const shutdownService = new PluginManagerShutdownService(manager, manager.logger);
    const archiveInstaller = new PluginExtensionArchiveInstaller(
      (filePath: string, options: { enable?: boolean }) => manager.installUploadedPluginArchive(filePath, options),
      (packageDir: string, options: { enable?: boolean }) => manager.installPluginDirectory(packageDir, options),
    );

    return {
      runtime,
      registry,
      discovery,
      marketplace,
      admin,
      lifecycle,
      adminRuntime,
      runtimeState,
      installation,
      updateApproval,
      telemetry,
      scaffold,
      extensions,
      bootstrap,
      discoveryCoordinator,
      shutdownService,
      archiveInstaller,
    };
  }
}
