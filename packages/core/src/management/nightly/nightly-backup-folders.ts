import { ProjectPaths } from '@core/config/paths';

/**
 * The folders a nightly copy takes: everything an operator or a site writes on this server. The
 * framework's own code is not among them — it is the release image, and the copy restores onto it.
 * Each is copied to `files/<key>` and put back from there.
 */
export class NightlyBackupFolders {
  static all(): { key: string; dir: string }[] {
    return [
      { key: 'data', dir: ProjectPaths.getDataDir() },
      { key: 'plugins', dir: ProjectPaths.getPluginsDir() },
      { key: 'themes', dir: ProjectPaths.getThemesDir() },
      { key: 'appearance', dir: ProjectPaths.getAppearancesDir() },
      { key: 'uploads', dir: ProjectPaths.getUploadsRoot() },
      { key: 'private', dir: ProjectPaths.getPrivateUploadsDir() },
    ];
  }

  /** An npm download cache inside a plugin or theme: rebuilt on install, and gigabytes of it are not data. */
  static isSkipped(name: string): boolean {
    return name === '.npm-cache';
  }
}
