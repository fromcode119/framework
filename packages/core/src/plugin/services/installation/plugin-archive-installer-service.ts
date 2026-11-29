import { PluginUpdateApproval } from '@core/plugin/services/installation/plugin-update-approval';
import { MarketplaceOfferMatch } from '@core/marketplace/marketplace-offer-match';
import { BackupSectionKey } from '@core/management/enums/backup-section-key.enum';
import { ExtensionVendorGuard } from '@core/extensions/extension-vendor-guard';
import fs from 'fs';
import path from 'path';
import type { IPluginManifest } from '@core/plugin/interfaces/plugin-manifest.interface';
import { BackupService } from '@core/management/backup-service';
import { SafeArchive } from '@core/security/safe-archive';
import { PluginPackageValidator } from '@core/plugin/services/installation/plugin-package-validator';
import { PluginDependencyInstallerService } from '@core/plugin/services/installation/plugin-dependency-installer-service';
import { PluginDirectoryAction } from '@core/plugin/services/installation/enums/plugin-directory-action.enum';
import { ExtensionDirectorySwap } from '@core/extensions/extension-directory-swap';
import { ProcessScratchDirectory } from '@core/management/process-scratch-directory';
import { PluginCoreCompatibility } from '@core/plugin/services/runtime/plugin-core-compatibility';
import { PluginCoreIncompatibleError } from '@core/plugin/services/installation/plugin-core-incompatible-error';

/**
 * PluginArchiveInstallerService
 *
 * Extracts an uploaded plugin archive (.zip / .tar.gz), locates its manifest,
 * and installs it into the plugins root. Extracted from DiscoveryService to keep
 * that class under the size limit; DiscoveryService delegates to this service and
 * keeps the same public method surface (installFromZip / findManifestDir / moveDir).
 */
export class PluginArchiveInstallerService {
  constructor(
    private pluginsRoot: string,
    private dependencyInstaller: PluginDependencyInstallerService,
    /** The core version this installation runs. Lazy by default to keep the engine out of the module graph (no cycle). */
    private readonly coreVersion: () => string | Promise<string> = async () => (await import('@core/management/system-update-service')).SystemUpdateService.installedVersion(),
  ) {}

  /** Asked before an installed plugin's files are replaced; throws to keep the version that runs (PluginUpdateApproval). */
  beforeReplace: (manifest: IPluginManifest, contentDir: string) => Promise<void> = async () => undefined;

  public findManifestDir(dir: string): string | null {
    if (fs.existsSync(path.join(dir, 'manifest.json'))) return dir;
    const items = fs.readdirSync(dir);
    for (const item of items) {
      const fullPath = path.join(dir, item);
      if (fs.statSync(fullPath).isDirectory()) {
        const found = this.findManifestDir(fullPath);
        if (found) return found;
      }
    }
    return null;
  }

  /** Throws when `dir` is a git checkout — an archive install or a delete must never destroy source. */
  static refuseSourceCheckout(dir: string, slug: string, action: PluginDirectoryAction): void {
    // An EMPTY path must never be checked: `path.join('', '.git')` is the process's working directory,
    // which is the framework checkout itself — every plugin without a recorded path looked like source.
    if (!String(dir || '').trim()) return;
    if (!fs.existsSync(path.join(dir, '.git'))) return;
    throw new Error(
      `Refusing to ${String(action.value)} plugin "${slug}": its directory is a git checkout (source), not an installed package. `
      + 'Update or remove a source plugin through its repository, not from the admin.',
    );
  }

  /** Throws when the plugin installed at `dir` comes from another vendor than `manifest` (see ExtensionVendorGuard). */
  static refuseOtherVendor(dir: string, manifest: IPluginManifest): void {
    ExtensionVendorGuard.refuse(dir, 'manifest.json', manifest, 'plugin');
  }

  public moveDir(src: string, dest: string) {
    const files = fs.readdirSync(src);
    for (const file of files) {
      const srcFile = path.join(src, file);
      const destFile = path.join(dest, file);

      if (fs.statSync(srcFile).isDirectory()) {
        if (!fs.existsSync(destFile)) fs.mkdirSync(destFile, { recursive: true });
        this.moveDir(srcFile, destFile);
      } else {
        try {
          fs.renameSync(srcFile, destFile);
        } catch (e) {
          fs.copyFileSync(srcFile, destFile);
          fs.unlinkSync(srcFile);
        }
      }
    }
  }

  private isZipArchive(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.zip') return true;
    if (ext === '.tar' || ext === '.tgz' || ext === '.gz') return false;

    // Upload middleware can strip extensions; detect ZIP by signature ("PK").
    try {
      const fd = fs.openSync(filePath, 'r');
      try {
        const header = Buffer.alloc(4);
        const bytesRead = fs.readSync(fd, header, 0, 4, 0);
        return bytesRead >= 2 && header[0] === 0x50 && header[1] === 0x4b;
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return false;
    }
  }

  /**
   * `expected`, when given, is what a catalogue offered: the package is refused unless its own manifest
   * names that slug and version. A marketplace entry is typed separately from the file it points at, so
   * without this an entry saying 1.0.1 installed a package saying 1.0.0 and offered the update forever.
   */
  async installFromZip(filePath: string, expected?: { slug: string; version: string }): Promise<IPluginManifest> {
    const tempDir = ProcessScratchDirectory.make('fromcode-plugin-ext-');

    try {
      if (this.isZipArchive(filePath)) {
        SafeArchive.extractZip(filePath, tempDir);
      } else {
        try {
          await BackupService.restore(filePath, tempDir);
        } catch (error: any) {
          if (String(error?.message || '').includes('TAR_BAD_ARCHIVE')) {
            throw new Error('Unsupported archive format. Upload a .zip or .tar.gz plugin package.');
          }
          throw error;
        }
      }

      return await this.place(tempDir, { keepSource: false, expected });
    } finally {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch (e) {}
    }
  }

  /**
   * Installs a plugin that is ALREADY a package directory on disk.
   *
   * What a locally built plugin is. Sources stages a cleaned, checksum-stamped package; zipping it
   * so that this method's archive twin could unzip it back into the same shape was the round trip,
   * and the zip was the step where the packaging silently stopped happening.
   *
   * The staged directory is COPIED, not moved: it is the build output, and a download still has to
   * be able to archive it afterwards.
   */
  async installFromDirectory(packageDir: string): Promise<IPluginManifest> {
    if (!fs.existsSync(packageDir) || !fs.statSync(packageDir).isDirectory()) {
      throw new Error(`Invalid plugin package: "${packageDir}" is not a directory.`);
    }
    return this.place(packageDir, { keepSource: true });
  }

  /**
   * A package that needs a newer core than this installation runs is never written, whichever way it
   * arrived (marketplace, upload, a Sources build). The version already installed keeps running; the
   * newer one is installed only once the core can run it. Checked here, before anything is backed up or
   * swapped, because this is the one place every install path passes through.
   */
  private async refuseIfCoreTooOld(manifest: IPluginManifest): Promise<void> {
    if (!manifest.engines?.core) return;
    const compatibility = PluginCoreCompatibility.check(manifest, String(await this.coreVersion()));
    if (compatibility.ok) return;
    throw new PluginCoreIncompatibleError(manifest.slug, compatibility, PluginCoreCompatibility.message(manifest.slug, compatibility));
  }

  /**
   * Puts a plugin content directory in place, wherever it came from.
   *
   * The half of an install that is not about archives. Shared by both entry points so they cannot
   * drift — a difference between them is a plugin that installs correctly only one of the two ways.
   */
  private async place(sourceDir: string, options: { keepSource: boolean; expected?: { slug: string; version: string } }): Promise<IPluginManifest> {
    const contentDir = this.findManifestDir(sourceDir);
    if (!contentDir) {
      throw new Error('Invalid plugin: manifest.json not found anywhere in the package.');
    }

    const manifestContent = fs.readFileSync(path.join(contentDir, 'manifest.json'), 'utf8');
    const manifest: IPluginManifest = JSON.parse(manifestContent);
    if (options.expected) MarketplaceOfferMatch.assert('plugin', options.expected, manifest);
    PluginPackageValidator.validateInstalledPackage(contentDir, manifest);
    await this.refuseIfCoreTooOld(manifest);
    const targetDir = path.join(this.pluginsRoot, manifest.slug);

    if (fs.existsSync(targetDir)) {
      // A plugin directory that is a git CHECKOUT is somebody's source tree (a developer's mounted
      // plugins folder), not an installed artifact. Replacing it with a packed archive deletes the
      // TypeScript, the tests and the repository metadata — which happened once, from an admin
      // upload over a mounted repo. Source is updated from its repository, never from a package.
      PluginArchiveInstallerService.refuseSourceCheckout(targetDir, manifest.slug, PluginDirectoryAction.REPLACE);
      PluginArchiveInstallerService.refuseOtherVendor(targetDir, manifest);
      await this.beforeReplace(manifest, contentDir);
      await BackupService.create(manifest.slug, targetDir, BackupSectionKey.PLUGINS);
    }

    // Built beside the live directory and swapped in whole: a reader never sees it half-written.
    await ExtensionDirectorySwap.replace(targetDir, async (stagingDir) => {
      if (options.keepSource) {
        ExtensionDirectorySwap.copyTree(contentDir, stagingDir);
      } else {
        this.moveDir(contentDir, stagingDir);
      }
      await this.dependencyInstaller.ensureInstalled(stagingDir);
    });
    PluginUpdateApproval.clear(manifest.slug, String(manifest.version || ''));
    return manifest;
  }
}
