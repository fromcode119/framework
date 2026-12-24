import { ExtensionScope } from '@fromcode119/core';
import * as path from 'path';
import { RequestHandler } from 'express';
import { Logger } from '@fromcode119/core';
import { BuildService } from '@sources/packaging/build-service';
import { BuildSourceSecretService } from '@sources/sources/build-source-secret-service';
import { BuildSourceService } from '@sources/sources/build-source-service';
import { BuildSourceIdentity } from '@sources/sources/build-source-identity';
import { SharedGitTokenService } from '@sources/sources/shared-git-token-service';
import { SharedGitTokenStore } from '@sources/sources/shared-git-token-store';
import { CatalogContributionService } from '@sources/catalog/catalog-contribution-service';
import { SourceProviders } from '@sources/providers/source-providers';
import { LegacyWorkspaceAdoption } from '@sources/settings/legacy-workspace-adoption';
import { PackageBuilder } from '@sources/packaging/package-builder';
import { StagedVersionPruner } from '@sources/packaging/staged-version-pruner';
import { SourcesEvents } from '@sources/events/sources-events';
import { SourcesRouter } from '@sources/http/sources-router';
import { BuildPackageArtifactHook } from '@sources/events/hooks/build-package-artifact-hook';
import { BuildPackageDownloadHook } from '@sources/events/hooks/build-package-download-hook';
import { BuildSourceDeleteHook } from '@sources/events/hooks/build-source-delete-hook';
import { BuildSourceListHook } from '@sources/events/hooks/build-source-list-hook';
import { BuildSourceSyncHook } from '@sources/events/hooks/build-source-sync-hook';
import { BuildTriggerHook } from '@sources/events/hooks/build-trigger-hook';
import { BuildUpdatesCheckHook } from '@sources/events/hooks/build-updates-check-hook';
import { PlatformScopedHooks } from '@sources/events/hooks/platform-scoped-hooks';
import { ISourcesModuleInput } from '@sources/interfaces/sources-module-input.interface';

/**
 * Wires Sources into the running framework.
 *
 * This is what a plugin's `onInit` used to be, minus the plugin. There is no manifest to read, no
 * capability to request, no integrity checksum over the framework's own code, and no sandbox between
 * these services and the framework they are part of — every dependency below is passed in by the
 * caller that already owns it.
 *
 * The one thing it keeps from the plugin era is the HOOK surface. Those events are a real contract:
 * the plugin-management plugin calls them, and a plugin is exactly the kind of thing that should reach Sources
 * through a published event rather than an import.
 */
export class SourcesModule {
  private static readonly logger = new Logger({ namespace: 'sources' });

  /**
   * Builds the service graph and returns the router for the caller to mount.
   *
   * Registration of the hooks, the timer and the catalogue contribution happens here rather than in
   * the caller, because they are this module's business and a caller that had to remember them is a
   * caller that will one day forget one.
   */
  private static readonly TIMER = 'sources:auto-build';

  static install(input: ISourcesModuleInput): SourcesRouter {
    const workspaceRoot = SourcesModule.resolveWorkspaceRoot(input);
    SourcesModule.logger.info(`Build workspace: ${workspaceRoot}`);

    const secrets = new BuildSourceSecretService(input.secrets);
    const sharedToken = new SharedGitTokenStore(input.db, secrets);
    const buildSourceService = new BuildSourceService(input.db, secrets, sharedToken);
    const packageBuilder = new PackageBuilder(
      path.join(workspaceRoot, 'plugins'),
      path.join(workspaceRoot, 'themes'),
      path.join(workspaceRoot, 'core'),
    );
    const sourceDir = path.join(workspaceRoot, 'source');
    const pruner = new StagedVersionPruner(packageBuilder, input.keepBuilds ?? (async () => null), (message) => SourcesModule.logger.info(message));
    const buildService = new BuildService(
      input.db,
      (key) => SourceProviders.find(key, sourceDir),
      packageBuilder,
      buildSourceService,
      (event) => {
        void input.hooks.emit(SourcesEvents.PACKAGE_BUILT, event);
        void pruner.prune(event.type, event.slug, event.version)
          .catch((error) => SourcesModule.logger.warn(`Older builds of ${event.slug} were not removed: ${error?.message ?? error}`));
      },
      input.installer,
      input.buildsUnverifiedCommits,
      input.sitePublisher,
    );

    SourcesModule.registerHooks(input, buildService);
    SourcesModule.registerCatalogue(input, buildSourceService, buildService);
    void SourcesModule.registerTimer(input, buildService);

    const providerOf = (key: string): ReturnType<typeof SourceProviders.find> => SourceProviders.find(key, sourceDir);
    return new SourcesRouter(buildService, input.adminGuard, new SharedGitTokenService(sharedToken, buildSourceService, providerOf));
  }

  /**
   * The agent's OWN workspace — never the directory the platform runs from.
   *
   * `process.cwd()` in the api container is `/app`, which the app user cannot write, and `/app/plugins`
   * and `/app/themes` are the LIVE mounted repositories: pointing build output there would write over
   * the sources it packages.
   */
  private static resolveWorkspaceRoot(input: ISourcesModuleInput): string {
    if (input.workspaceRoot) return path.resolve(input.workspaceRoot);

    const root = path.resolve(input.projectRoot, 'data', 'sources');
    LegacyWorkspaceAdoption.adopt(root, (message) => SourcesModule.logger.info(message));
    return root;
  }

  private static registerHooks(input: ISourcesModuleInput, buildService: BuildService): void {
    // Every Sources hook is a platform control — see PlatformScopedHooks.
    const hooks = new PlatformScopedHooks(input.hooks);
    BuildPackageArtifactHook.register(hooks, buildService);
    BuildPackageDownloadHook.register(hooks, buildService);
    BuildSourceDeleteHook.register(hooks, buildService);
    BuildSourceListHook.register(hooks, buildService);
    BuildSourceSyncHook.register(hooks, buildService);
    BuildTriggerHook.register(hooks, buildService);
    BuildUpdatesCheckHook.register(hooks, buildService);
  }

  /**
   * Offers every built version to the admin's catalogue.
   *
   * This is what makes a new version visible on the Plugins screen without anyone opening Sources:
   * the counter, the badge and the update action all read that catalogue already.
   */
  private static registerCatalogue(
    input: ISourcesModuleInput,
    buildSourceService: BuildSourceService,
    buildService: BuildService,
  ): void {
    if (!input.catalog) return;

    input.catalog.contribute(
      async () => CatalogContributionService.entriesFrom(await buildSourceService.listSanitizedSources()),
      // Where the offered package actually is. An offer from here is something this installation
      // built, and its catalogue row carries only a filename — without this an installer resolved that
      // name against the remote marketplace and fetched a package that had never been published there.
      //
      // An ARCHIVE or the STAGED DIRECTORY, because a build writes only the latter: the zip appears
      // when somebody presses Download. Asking for the archive alone answered null for every source
      // nobody had downloaded, so the offer said "we have it" and the install then said it could not
      // be found — which is what the admin's Update button did for every locally built plugin.
      //
      // `find`, not `resolve`: this answers with a PATH, and a kind nobody could name must not fall
      // through to the plugins root and hand back somebody else's package.
      async (slug: string, kind: string) => {
        const scope = ExtensionScope.find(kind);
        if (!scope) return null;
        return buildService.resolveInstallablePackagePath(BuildSourceIdentity.parse(scope, slug));
      },
    );
    SourcesModule.logger.info('Offering built versions to the admin catalogue.');
  }

  /**
   * The timer behind each source's "Build automatically", every Settings → General "Check for new
   * commits every" minutes. Saving that setting schedules it again at once.
   *
   * Registered unconditionally: it was once gated behind an environment variable no admin screen
   * mentioned and nothing set, so the toggle could never fire a build on any deployment. Its interval
   * was a fixed 15 minutes in code until it became that setting.
   */
  private static async registerTimer(input: ISourcesModuleInput, buildService: BuildService): Promise<void> {
    if (!input.scheduler) return;
    input.checkInterval?.onChange(() => { void SourcesModule.scheduleTimer(input, buildService); });
    await SourcesModule.scheduleTimer(input, buildService);
  }

  private static async scheduleTimer(input: ISourcesModuleInput, buildService: BuildService): Promise<void> {
    const scheduler = input.scheduler;
    if (!scheduler) return;
    try {
      const minutes = await input.checkInterval?.read() ?? null;
      if (minutes === null) {
        await scheduler.deactivate(SourcesModule.TIMER);
        SourcesModule.logger.info('Auto-build checks are off (Settings → General).');
        return;
      }
      await scheduler.register(SourcesModule.TIMER, `${minutes}m`, async () => {
        await buildService.checkAndBuildUpdates();
      });
      SourcesModule.logger.info(`Auto-build checks every ${minutes} min.`);
    } catch (error: unknown) {
      SourcesModule.logger.warn(`Could not schedule auto-build: ${String((error as Error)?.message ?? error)}`);
    }
  }
}
