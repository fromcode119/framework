import { DependencyIssueKind } from '@core/plugin/services/enums/dependency-issue-kind.enum';

import path from 'path';
import semver from 'semver';
import { Logger } from '@core/logging';
import type { IFromcodePlugin } from '@core/interfaces/fromcode-plugin.interface';
import type { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import type { IPluginManifest } from '@core/plugin/interfaces/plugin-manifest.interface';

import type { IDependencyIssue } from '@core/plugin/services/interfaces/dependency-issue.interface';
import { PluginDependencyInstallerService } from '@core/plugin/services/installation/plugin-dependency-installer-service';
import { PluginArchiveInstallerService } from '@core/plugin/services/installation/plugin-archive-installer-service';
import { PluginDirectoryScannerService } from '@core/plugin/services/installation/plugin-directory-scanner-service';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';

export class DiscoveryService {
  private logger = new Logger({ namespace: 'discovery-service' });
  private dependencyInstaller: PluginDependencyInstallerService;
  private archiveInstaller: PluginArchiveInstallerService;
  private scanner: PluginDirectoryScannerService;

  constructor(private pluginsRoot: string, private projectRoot: string, hosts: ConstructorParameters<typeof PluginDirectoryScannerService>[4] = null) {
    this.dependencyInstaller = new PluginDependencyInstallerService(projectRoot);
    this.archiveInstaller = new PluginArchiveInstallerService(pluginsRoot, this.dependencyInstaller);
    this.scanner = new PluginDirectoryScannerService(pluginsRoot, projectRoot, this.logger, this.dependencyInstaller, hosts);
  }

  /** @see PluginArchiveInstallerService.beforeReplace */
  set beforeReplace(check: PluginArchiveInstallerService['beforeReplace']) {
    this.archiveInstaller.beforeReplace = check;
  }

  public async discoverPlugins(
    existingPlugins: Map<string, ILoadedPlugin>,
    installedState: Record<string, { sandboxConfig?: any; state?: unknown }> = {},
    onlySlug?: string,
  ): Promise<{
    discovered: { plugin: any, path: string }[],
    errored: { manifest: any, path: string, error: string }[]
  }> {
    return this.scanner.discoverPlugins(existingPlugins, installedState, onlySlug);
  }

  /** @see PluginDirectoryScannerService.releaseLoaded */
  releaseLoaded(slug: string): Promise<void> {
    return this.scanner.releaseLoaded(slug);
  }

  /**
   * Plugins in the order their dependencies need. `reportMissing` is for a list that IS everything installed
   * (discovery): a dependency absent from it is then not installed, and worth a warning. A subset (one site's
   * plugins) cannot say that, since a dependency left out of it is installed and simply not enabled there; it
   * is sorted by the dependencies it does contain and nothing is claimed about the rest.
   */
  public resolveDependencies(plugins: IFromcodePlugin[], options: { reportMissing?: boolean } = {}): IFromcodePlugin[] {
    const adj: Map<string, string[]> = new Map();
    const inDegree: Map<string, number> = new Map();
    const pluginMap: Map<string, IFromcodePlugin> = new Map();

    plugins.forEach(p => {
      pluginMap.set(p.manifest.slug, p);
      if (!adj.has(p.manifest.slug)) adj.set(p.manifest.slug, []);
      if (!inDegree.has(p.manifest.slug)) inDegree.set(p.manifest.slug, 0);
    });

    plugins.forEach(p => {
      if (p.manifest.dependencies) {
        Object.keys(p.manifest.dependencies).forEach(depSlug => {
          if (pluginMap.has(depSlug)) {
            adj.get(depSlug)!.push(p.manifest.slug);
            inDegree.set(p.manifest.slug, (inDegree.get(p.manifest.slug) || 0) + 1);
          } else {
            // Don't block sorting on a missing dependency; validation happens elsewhere.
            if (options.reportMissing !== false) this.logger.warn(`Plugin "${p.manifest.slug}" depends on "${depSlug}" but it's not installed.`);
          }
        });
      }
    });

    const queue: string[] = [];
    inDegree.forEach((degree, slug) => {
      if (degree === 0) queue.push(slug);
    });

    const result: IFromcodePlugin[] = [];
    const processed = new Set<string>();

    while (queue.length > 0) {
      const u = queue.shift()!;
      result.push(pluginMap.get(u)!);
      processed.add(u);

      adj.get(u)?.forEach(v => {
        inDegree.set(v, inDegree.get(v)! - 1);
        if (inDegree.get(v) === 0) queue.push(v);
      });
    }

    if (result.length !== plugins.length) {
      const missing = plugins.filter(p => !processed.has(p.manifest.slug));
      const cycleNodes = missing.map(p => p.manifest.slug);
      
      // Check if it's really a cycle or just missing dependencies
      const realMissingDeps = new Set<string>();
      cycleNodes.forEach(slug => {
         const p = pluginMap.get(slug);
         if (p?.manifest.dependencies) {
            Object.keys(p.manifest.dependencies).forEach(dep => {
               if (!pluginMap.has(dep)) realMissingDeps.add(dep);
            });
         }
      });

      if (realMissingDeps.size > 0) {
         throw new Error(`Missing dependencies detected: ${Array.from(realMissingDeps).join(', ')}. Please install them.`);
      }

      throw new Error(`Circular dependency detected involving plugins: ${cycleNodes.join(', ')}`);
    }

    return result;
  }

  public checkDependencies(manifest: IPluginManifest, plugins: Map<string, ILoadedPlugin>, options: { checkActive?: boolean } = {}): IDependencyIssue[] {
    const issues: IDependencyIssue[] = [];
    if (!manifest.dependencies) return issues;

    for (const [depSlug, versionRange] of Object.entries(manifest.dependencies)) {
      const dependency = plugins.get(depSlug);
      
      if (!dependency) {
        issues.push({ slug: depSlug, expected: versionRange, type: DependencyIssueKind.MISSING });
        continue;
      }

      if (!semver.satisfies(dependency.manifest.version, versionRange)) {
        issues.push({ slug: depSlug, expected: versionRange, actual: dependency.manifest.version, type: DependencyIssueKind.INCOMPATIBLE });
        continue;
      }

      if (options.checkActive && dependency.state !== PluginState.ACTIVE) {
        issues.push({ slug: depSlug, expected: versionRange, type: DependencyIssueKind.INACTIVE });
      }
    }
    return issues;
  }

  public validateDependencies(manifest: IPluginManifest, plugins: Map<string, ILoadedPlugin>): void {
    const issues = this.checkDependencies(manifest, plugins);
    if (issues.length > 0) {
      const issue = issues[0];
      if (issue.type === DependencyIssueKind.MISSING) {
        throw new Error(`Missing dependency: Plugin "${manifest.slug}" requires "${issue.slug}" (${issue.expected})`);
      } else if (issue.type === DependencyIssueKind.INCOMPATIBLE) {
        throw new Error(`Incompatible dependency: Plugin "${manifest.slug}" requires "${issue.slug}" version "${issue.expected}", but version "${issue.actual}" is installed.`);
      }
    }
  }

  public findManifestDir(dir: string): string | null {
    return this.archiveInstaller.findManifestDir(dir);
  }

  public moveDir(src: string, dest: string) {
    this.archiveInstaller.moveDir(src, dest);
  }

  async installFromZip(filePath: string, expected?: { slug: string; version: string }): Promise<IPluginManifest> {
    return this.archiveInstaller.installFromZip(filePath, expected);
  }

  /** Installs a plugin from a package directory this installation built. */
  async installFromDirectory(packageDir: string): Promise<IPluginManifest> {
    return this.archiveInstaller.installFromDirectory(packageDir);
  }
}
