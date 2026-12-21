import { MarketplaceOfferMatch } from '@core/marketplace/marketplace-offer-match';
import path from 'path';
import { ExtensionVendorGuard } from '@core/extensions/extension-vendor-guard';
import fs from 'fs';
import { Logger } from '@core/logging';
import { BackupService } from '@core/management/backup-service';
import { SafeArchive } from '@core/security/safe-archive';
import { MarketplaceClient, MarketplaceUrlService } from '@fromcode119/marketplace-client';
import { IAppearanceManifest } from '@core/appearance/interfaces/appearance-manifest.interface';
import { AppearanceWorkspaceDeclarationReader } from '@core/appearance/appearance-workspace-declaration-reader';
import { ExtensionDirectorySwap } from '@core/extensions/extension-directory-swap';

/**
 * Installs an admin appearance package (marketplace download or uploaded zip) into the appearances
 * dir (APPEARANCE_DIR, bind-mounted). Appearances are presentation bundles — no dependencies, seeds,
 * or bundled plugins — so this is a lean download → unpack, much smaller than the theme installer.
 * Once landed, the admin's AppearanceRuntimeLoader picks the bundle up at runtime.
 */
export class AppearanceInstallerService {
  constructor(
    private readonly logger: Logger,
    private readonly appearancesRoot: string,
    private readonly client: MarketplaceClient,
  ) {}

  async installAppearance(pkg: { slug: string; downloadUrl: string; artifactSha256?: string; version?: string }): Promise<IAppearanceManifest> {
    const slug = String(pkg?.slug || '').trim();
    if (!slug) throw new Error('Appearance install requires a slug.');
    const downloadUrl = this.client.resolveDownloadUrl(pkg.downloadUrl);
    this.logger.info(`Installing appearance "${slug}" from ${MarketplaceUrlService.redact(downloadUrl)}...`);
    const tempDir = path.join(this.appearancesRoot, `.tmp-install-${slug}-${Date.now()}`);
    fs.mkdirSync(tempDir, { recursive: true });
    try {
      await BackupService.downloadAndExtract(downloadUrl, tempDir, { label: `appearance "${slug}"`, sha256: pkg.artifactSha256 }, this.client.requestHeaders(downloadUrl));
      const contentDir = this.findManifestDir(tempDir);
      if (!contentDir) throw new Error('Invalid appearance: appearance.json not found in the package.');
      const incoming: IAppearanceManifest = JSON.parse(fs.readFileSync(path.join(contentDir, 'appearance.json'), 'utf8'));
      MarketplaceOfferMatch.assert('appearance', { slug, version: pkg.version }, incoming);
      return this.finalize(tempDir, slug);
    } finally {
      if (fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }

  async installFromUrl(url: string): Promise<IAppearanceManifest> {
    const trimmed = String(url || '').trim();
    if (!trimmed) throw new Error('Appearance install requires a URL.');
    this.logger.info(`Installing appearance from URL ${MarketplaceUrlService.redact(trimmed)}...`);
    const tempDir = path.join(this.appearancesRoot, `.tmp-url-${Date.now()}`);
    fs.mkdirSync(tempDir, { recursive: true });
    try {
      await BackupService.downloadAndExtract(trimmed, tempDir);
      return this.finalize(tempDir, '');
    } finally {
      if (fs.existsSync(tempDir)) fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }

  async installFromZip(filePath: string): Promise<IAppearanceManifest> {
    const tempDir = path.join(path.dirname(filePath), `appearance-ext-${Date.now()}`);
    fs.mkdirSync(tempDir, { recursive: true });
    try {
      if (this.isZipArchive(filePath)) {
        SafeArchive.extractZip(filePath, tempDir);
      } else {
        await BackupService.restore(filePath, tempDir);
      }
      return this.finalize(tempDir, '');
    } finally {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch (e) {
        this.logger.warn(`Failed to clean up temp dir ${tempDir}: ${(e as Error).message}`);
      }
    }
  }

  /**
   * Installs an appearance that is ALREADY a package directory on disk — what a locally built one is.
   *
   * Copied rather than moved: the staged directory is the build output, and a download still has to
   * be able to archive it afterwards.
   */
  installFromDirectory(packageDir: string): IAppearanceManifest {
    if (!fs.existsSync(packageDir) || !fs.statSync(packageDir).isDirectory()) {
      throw new Error(`Invalid appearance package: "${packageDir}" is not a directory.`);
    }
    return this.finalize(packageDir, '', { keepSource: true });
  }

  private finalize(
    extractedDir: string,
    expectedSlug: string,
    options: { keepSource: boolean } = { keepSource: false },
  ): IAppearanceManifest {
    const contentDir = this.findManifestDir(extractedDir);
    if (!contentDir) throw new Error('Invalid appearance: appearance.json not found in the package.');
    const manifest: IAppearanceManifest = JSON.parse(fs.readFileSync(path.join(contentDir, 'appearance.json'), 'utf8'));
    const slug = String(manifest?.slug || expectedSlug || '').trim();
    if (!slug) throw new Error('Invalid appearance: missing "slug" in appearance.json.');
    // Refused here, before anything is written: a `workspace` block that contradicts itself would otherwise
    // install and then hide the whole appearance from the list.
    AppearanceWorkspaceDeclarationReader.read(manifest);
    const targetDir = path.join(this.appearancesRoot, slug);
    ExtensionVendorGuard.refuse(targetDir, 'appearance.json', { slug, namespace: manifest.namespace }, 'appearance');
    // Swapped in whole: a console loading this appearance never meets it half-written.
    ExtensionDirectorySwap.replaceSync(targetDir, (stagingDir) => {
      if (options.keepSource) ExtensionDirectorySwap.copyTree(contentDir, stagingDir);
      else this.moveDir(contentDir, stagingDir);
    });
    this.logger.info(`Appearance "${slug}" installed to ${targetDir}.`);
    return manifest;
  }

  private findManifestDir(dir: string): string | null {
    if (fs.existsSync(path.join(dir, 'appearance.json'))) return dir;
    for (const item of fs.readdirSync(dir)) {
      const full = path.join(dir, item);
      if (fs.statSync(full).isDirectory()) {
        const found = this.findManifestDir(full);
        if (found) return found;
      }
    }
    return null;
  }

  private isZipArchive(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.zip') return true;
    if (ext === '.tar' || ext === '.tgz' || ext === '.gz') return false;
    try {
      const fd = fs.openSync(filePath, 'r');
      try {
        const h = Buffer.alloc(4);
        const n = fs.readSync(fd, h, 0, 4, 0);
        return n >= 2 && h[0] === 0x50 && h[1] === 0x4b;
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return false;
    }
  }

  private moveDir(src: string, dest: string): void {
    for (const file of fs.readdirSync(src)) {
      const s = path.join(src, file);
      const d = path.join(dest, file);
      if (fs.statSync(s).isDirectory()) {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
        this.moveDir(s, d);
      } else {
        try { fs.renameSync(s, d); } catch { fs.copyFileSync(s, d); fs.unlinkSync(s); }
      }
    }
  }
}
