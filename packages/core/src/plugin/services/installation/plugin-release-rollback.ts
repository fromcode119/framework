import * as fs from 'fs';
import * as path from 'path';
import Module from 'module';
import { BackupService } from '@core/management/backup-service';
import { BackupSectionKey } from '@core/management/enums/backup-section-key.enum';
import type { Logger } from '@core/logging';
import { PluginInstallRollback } from '@core/plugin/services/installation/plugin-install-rollback';

/**
 * A new plugin version that cannot start never replaces the one that worked.
 *
 * An update puts the new files in place and the plugin registers on the next start (or on its process
 * swap). When that registration throws — an `onInit` error, a capability its manifest does not declare —
 * the plugin used to stay down, and every plugin depending on it went down with it: one such release
 * took a live shop down for 45 minutes. Here the files the update backed up are put back, the version
 * that failed is remembered so automatic updates do not install it again, and the caller registers the
 * previous version in the same pass, before any dependent of it is registered.
 *
 * It only ever goes back to the version that last started cleanly. A plugin that fails without having
 * been updated (a database that is down at boot) is not downgraded: there is nothing newer to undo.
 */
export class PluginReleaseRollback {
  static readonly TEMPLATE = 'plugin-rolled-back';
  /** With no clean start on record yet, only a backup this recent counts as the update being undone. */
  static readonly UNRECORDED_BACKUP_MAX_AGE_MS = 24 * 60 * 60 * 1000;

  constructor(private readonly logger: Logger) {}

  /** The record lives beside the plugin backups, which the rollback needs anyway. */
  static recordFile(): string {
    return path.join(BackupService.getBackupsDirectory(BackupSectionKey.PLUGINS.value), 'release-health.json');
  }

  /** Whether automatic updates should leave `version` of `slug` alone: it was rolled back once. */
  static isRejected(slug: string, version: string): boolean {
    return (PluginReleaseRollback.read().rejected[slug.toLowerCase()] || []).includes(version);
  }

  /** Called after a plugin registered cleanly: this is the version a later failed update goes back to. */
  static recordStarted(slug: string, version: string | undefined): void {
    if (!version) return;
    const record = PluginReleaseRollback.read();
    if (record.started[slug.toLowerCase()] === version) return;
    record.started[slug.toLowerCase()] = version;
    PluginReleaseRollback.write(record);
  }

  /**
   * Puts the previous version of `slug` back after `failedVersion` could not start. Resolves to the version
   * now on disk, or null when there was nothing safe to go back to (the files are then left as they were).
   */
  async restorePrevious(slug: string, failedVersion: string, pluginPath: string): Promise<string | null> {
    const lastStarted = PluginReleaseRollback.read().started[slug.toLowerCase()];
    if (lastStarted === failedVersion) return null;
    const backup = PluginInstallRollback.latestBackupSince(slug, lastStarted ? 0 : Date.now() - PluginReleaseRollback.UNRECORDED_BACKUP_MAX_AGE_MS);
    if (!backup) return null;
    const accept = (version: string) => Boolean(version) && version !== failedVersion && (!lastStarted || version === lastStarted);
    const restored = await PluginInstallRollback.restoreBackup(backup, slug, pluginPath, accept).catch((error: unknown) => {
      this.logger.error(`Could not put the previous version of "${slug}" back: ${String((error as Error)?.message || error)}`);
      return null;
    });
    if (!restored) return null;

    const record = PluginReleaseRollback.read();
    const rejected = new Set(record.rejected[slug.toLowerCase()] || []);
    rejected.add(failedVersion);
    record.rejected[slug.toLowerCase()] = [...rejected];
    PluginReleaseRollback.write(record);
    PluginReleaseRollback.forgetLoadedCode(pluginPath);
    return restored;
  }

  /** The module cache still holds the failed version's code; the restored files must be read afresh. */
  private static forgetLoadedCode(pluginPath: string): void {
    const cache = (Module as unknown as { _cache: Record<string, unknown> })._cache;
    const prefix = path.resolve(pluginPath) + path.sep;
    for (const key of Object.keys(cache)) if (key.startsWith(prefix)) delete cache[key];
  }

  private static read(): { started: Record<string, string>; rejected: Record<string, string[]> } {
    try {
      const parsed = JSON.parse(fs.readFileSync(PluginReleaseRollback.recordFile(), 'utf8'));
      return { started: parsed?.started || {}, rejected: parsed?.rejected || {} };
    } catch {
      return { started: {}, rejected: {} };
    }
  }

  private static write(record: { started: Record<string, string>; rejected: Record<string, string[]> }): void {
    try {
      fs.mkdirSync(path.dirname(PluginReleaseRollback.recordFile()), { recursive: true });
      fs.writeFileSync(PluginReleaseRollback.recordFile(), JSON.stringify(record, null, 2));
    } catch {
      // A read-only backups directory only loses the record: the rollback itself already happened.
    }
  }
}
