import * as fs from 'fs';
import * as path from 'path';
import type { Logger } from '@core/logging';
import type { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import type { IPluginManifest } from '@core/plugin/interfaces/plugin-manifest.interface';
import { BackupService } from '@core/management/backup-service';
import { BackupSectionKey } from '@core/management/enums/backup-section-key.enum';
import { ExtensionDirectorySwap } from '@core/extensions/extension-directory-swap';
import { PluginConsentSet } from '@core/plugin/consent/plugin-consent-set';
import { PluginConsentSummary } from '@core/plugin/consent/plugin-consent-summary';
import { PluginConsentRequiredError } from '@core/plugin/consent/plugin-consent-required-error';
import { SystemConstants } from '@core/constants/system.constants';
import { VersionComparisonService } from '@core/services/version-comparison-service';
import type { PluginApprovalGate } from '@core/plugin/services/runtime/plugin-approval-gate';

/**
 * A new version of an installed plugin that asks for more than was approved is not installed until it is.
 *
 * It used to be installed and then held: the new files went in, the running plugin was stopped, and
 * every plugin depending on it went down with it until somebody approved. Now the version that runs
 * keeps running, the new one waits beside it, the admins are asked, and approving installs it.
 */
export class PluginUpdateApproval {
  static readonly TEMPLATE = 'plugin-update-waiting';

  constructor(
    private readonly plugins: Map<string, ILoadedPlugin>,
    private readonly db: { update(table: string, where: Record<string, unknown>, values: Record<string, unknown>): Promise<unknown> },
    private readonly gate: Pick<PluginApprovalGate, 'carryForward' | 'notify'>,
    private readonly logger: Logger,
  ) {}

  /** Where a version waiting for approval is kept, one per plugin. */
  static directoryOf(slug: string): string {
    return path.join(BackupService.getBackupsDirectory(BackupSectionKey.PLUGINS.value), 'awaiting-approval', slug.toLowerCase());
  }

  /** The manifest of the version of `slug` that waits for approval, or null. */
  static waiting(slug: string): IPluginManifest | null {
    try {
      return JSON.parse(fs.readFileSync(path.join(PluginUpdateApproval.directoryOf(slug), 'manifest.json'), 'utf8'));
    } catch {
      return null;
    }
  }

  /**
   * Called before an installed plugin's files are replaced. Passes when its approval covers the new
   * version; otherwise keeps the new version aside and refuses the replacement with what it asks for.
   */
  async checkBeforeReplace(manifest: IPluginManifest, contentDir: string): Promise<void> {
    const plugin = this.plugins.get(manifest.slug);
    // Only the INSTALLED plugin says whether it is bundled: a package cannot exempt itself by declaring it.
    if (!plugin || plugin.manifest?.bundled === true) return;
    const approved = await this.gate.carryForward(manifest.slug, manifest, plugin.approvedCapabilities || []);
    plugin.approvedCapabilities = approved;
    if (PluginConsentSet.covers(manifest, approved)) return;

    const before = PluginUpdateApproval.waiting(manifest.slug)?.version;
    await ExtensionDirectorySwap.replace(PluginUpdateApproval.directoryOf(manifest.slug), async (staging) => {
      ExtensionDirectorySwap.copyTree(contentDir, staging);
    });
    const missing = PluginConsentSet.missing(manifest, approved);
    this.logger.warn(`Update of "${manifest.slug}" to v${manifest.version} waits for approval: it asks for ${missing.join(', ')}. v${plugin.manifest.version} keeps running.`);
    // One email while something waits: a release train of ten versions replaces the waiting one ten
    // times, and the screen always shows the newest, so the admins are told once, not ten times.
    if (!before) {
      await this.gate.notify(PluginUpdateApproval.TEMPLATE, { slug: manifest.slug, version: manifest.version, running: plugin.manifest.version, missing: missing.join(', ') });
    }
    throw new PluginConsentRequiredError(PluginConsentSummary.of(manifest, approved));
  }

  /**
   * Records the approval of the waiting version — `approve` must be exactly what it asks for — and
   * returns the directory to install it from. Null when nothing waits.
   */
  async approve(slug: string, approve: readonly string[]): Promise<string | null> {
    const manifest = PluginUpdateApproval.waiting(slug);
    const plugin = this.plugins.get(slug);
    if (!manifest || !plugin) return null;
    if (!PluginConsentSet.matches(manifest, approve)) {
      throw new PluginConsentRequiredError(PluginConsentSummary.of(manifest, plugin.approvedCapabilities || []));
    }
    plugin.approvedCapabilities = PluginConsentSet.of(manifest);
    await this.db.update(SystemConstants.TABLE.PLUGINS, { slug: slug.toLowerCase() }, { capabilities: JSON.stringify(plugin.approvedCapabilities), updated_at: new Date() });
    return PluginUpdateApproval.directoryOf(slug);
  }

  /** `installedVersion` is now in place: a waiting version that is not newer has nothing left to wait for. */
  static clear(slug: string, installedVersion: string): void {
    const waiting = PluginUpdateApproval.waiting(slug);
    if (!waiting || VersionComparisonService.isGreater(waiting.version, installedVersion)) return;
    fs.rmSync(PluginUpdateApproval.directoryOf(slug), { recursive: true, force: true });
  }
}
