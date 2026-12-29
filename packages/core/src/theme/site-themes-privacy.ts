import fs from 'fs';

/**
 * Keeps the themes sites uploaded readable by the app alone.
 *
 * Every theme and plugin process of the deployment runs as a user of its own, beside the others, and may read what
 * is readable by everybody. A platform theme is shared by its sites; a site's own is nobody else's, its server code
 * included. So the one directory above all of them is closed (0700): the app, which serves and copies them, passes,
 * and a process that draws a site's theme is given its own copy (`ThemeLocation.guestFiles`).
 */
export class SiteThemesPrivacy {
  private static readonly MODE = 0o700;

  /** Creates the directory closed, or closes one an earlier version left open. Answers why it stayed open, or null. */
  static close(tenantsRoot: string): string | null {
    try {
      fs.mkdirSync(tenantsRoot, { recursive: true, mode: SiteThemesPrivacy.MODE });
      const stat = fs.lstatSync(tenantsRoot);
      if (!stat.isDirectory()) return `${tenantsRoot} is not a directory`;
      if ((stat.mode & 0o777) === SiteThemesPrivacy.MODE) return null;
      // Closed only by its owner: closed by anybody else it would shut the app out of it as well.
      if (stat.uid !== process.getuid?.()) return `${tenantsRoot} belongs to another user (${stat.uid})`;
      fs.chmodSync(tenantsRoot, SiteThemesPrivacy.MODE);
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  }
}
