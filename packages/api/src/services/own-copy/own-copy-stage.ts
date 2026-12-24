import fs from 'fs';
import path from 'path';
import { ExtensionLicenceSeal, IExtensionLicenceSeal, ILoadedPlugin, IntegrityService } from '@fromcode119/core';
import { PackCleaner, ThemeSsrDependencyCollector } from '@fromcode119/extension-builder';

/**
 * Lays a package out on disk, in the folders a server reads: `plugins/`, `themes/`, `appearance/`, `deploy/`.
 *
 * Each extension is copied as it is installed here and cleaned the way a release is, so nothing a
 * developer left beside it travels. What it needs to run travels with it: the buyer's server should not
 * have to fetch anything for a tool to start.
 */
export class OwnCopyStage {
  /** Left by the dependency installer: the `node_modules` beside it is this plugin's own. */
  private static readonly INSTALLED_MARKER = '.fromcode-plugin-deps.json';
  private static readonly HOST_PROVIDED = '@fromcode119';

  constructor(private readonly root: string) {}

  async plugin(plugin: ILoadedPlugin, seal: IExtensionLicenceSeal): Promise<void> {
    const { slug } = plugin.manifest;
    if (!plugin.path) throw new Error(`"${slug}" has no folder on this server.`);
    const target = this.extension('plugins', slug, plugin.path);
    if (plugin.manifest.keyWhenHandedOver) ExtensionLicenceSeal.write(target, seal);
    if (fs.existsSync(path.join(plugin.path, OwnCopyStage.INSTALLED_MARKER))) {
      const own = path.join(plugin.path, 'node_modules');
      fs.cpSync(own, path.join(target, 'node_modules'), { recursive: true, filter: (source) => path.relative(own, source).split(path.sep)[0] !== OwnCopyStage.HOST_PROVIDED });
      fs.copyFileSync(path.join(plugin.path, OwnCopyStage.INSTALLED_MARKER), path.join(target, OwnCopyStage.INSTALLED_MARKER));
    }
    await IntegrityService.restampPlugin(target);
  }

  /** The theme without its first-day content: this site has its own pages, and they come in its archive. */
  theme(slug: string, source: string): void {
    const target = this.extension('themes', slug, source);
    const collected = ThemeSsrDependencyCollector.collect(source, target);
    if (collected.failed) throw new Error(`The theme "${slug}" cannot be packed: ${collected.step}`);
    fs.rmSync(path.join(target, 'public', 'uploads'), { recursive: true, force: true });
    const manifestPath = path.join(target, 'theme.json');
    const { seeds, ...manifest } = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>;
    if (seeds) fs.rmSync(path.join(target, String(seeds)), { force: true });
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  appearance(slug: string, source: string): void {
    this.extension('appearance', slug, source);
  }

  /** The files a server is started with. */
  deployment(source: string, env: string): void {
    fs.cpSync(source, path.join(this.root, 'deploy'), { recursive: true, filter: (file) => !['.env', 'targets.json'].includes(path.basename(file)) });
    this.file('deploy/.env', env);
  }

  file(relative: string, content: string): void {
    const target = path.join(this.root, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, { mode: 0o600 });
  }

  /** Every mounted folder exists before the first start, so Docker does not make it as root. */
  folders(...names: string[]): void {
    for (const name of names) fs.mkdirSync(path.join(this.root, name), { recursive: true });
  }

  private extension(kind: string, slug: string, source: string): string {
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(slug)) throw new Error(`"${slug}" is not the name of an extension.`);
    const target = path.join(this.root, kind, slug);
    fs.cpSync(source, target, { recursive: true, filter: (file) => !['node_modules', '.git'].includes(path.relative(source, file).split(path.sep)[0]) });
    PackCleaner.clean(target);
    return target;
  }
}
