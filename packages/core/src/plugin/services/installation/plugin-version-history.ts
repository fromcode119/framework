import * as fs from 'fs';
import * as path from 'path';
import { BackupService } from '@core/management/backup-service';
import { BackupSectionKey } from '@core/management/enums/backup-section-key.enum';
import { ProcessScratchDirectory } from '@core/management/process-scratch-directory';

/**
 * The earlier versions of a plugin this installation still has.
 *
 * Every replacement of a plugin — from the marketplace, an uploaded zip or a build — saves the version
 * it replaces first (`BackupService.create` in the install path), so going back does not depend on
 * where the plugin came from. Those backups are named by time; this reads which version each holds.
 */
export class PluginVersionHistory {
  /** The kept versions of `slug`, newest backup first; one entry per version. */
  static async kept(slug: string): Promise<{ version: string; savedAt: string }[]> {
    const seen = new Set<string>();
    const kept: { version: string; savedAt: string }[] = [];
    for (const backup of BackupService.listBackups(slug, BackupSectionKey.PLUGINS.value)) {
      const version = await PluginVersionHistory.withBackup(backup.file, slug, (dir) => PluginVersionHistory.versionIn(dir));
      if (!version || seen.has(version)) continue;
      seen.add(version);
      kept.push({ version, savedAt: new Date(backup.time).toISOString() });
    }
    return kept;
  }

  /**
   * Unpacks the kept `version` of `slug` and hands its directory to `use`; the copy is removed after.
   * Refuses a version that is not kept rather than installing another one.
   */
  static async useKept<T>(slug: string, version: string, use: (dir: string) => Promise<T>): Promise<T> {
    for (const backup of BackupService.listBackups(slug, BackupSectionKey.PLUGINS.value)) {
      const result = await PluginVersionHistory.withBackup(backup.file, slug, async (dir) => (
        PluginVersionHistory.versionIn(dir) === version ? { value: await use(dir) } : null
      ));
      if (result) return result.value;
    }
    throw new Error(`Version ${version} of "${slug}" is not kept on this installation.`);
  }

  private static async withBackup<T>(file: string, slug: string, use: (dir: string) => T | Promise<T>): Promise<T> {
    const scratch = ProcessScratchDirectory.make('fromcode-plugin-version-');
    try {
      await BackupService.restore(file, scratch);
      // A backup holds the plugin's directory, which is normally named by its slug.
      const named = path.join(scratch, slug);
      const only = fs.readdirSync(scratch);
      const dir = fs.existsSync(named) ? named : only.length === 1 ? path.join(scratch, only[0]) : scratch;
      return await use(dir);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  }

  private static versionIn(dir: string): string {
    try {
      return String(JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))?.version ?? '').trim();
    } catch {
      return '';
    }
  }
}
