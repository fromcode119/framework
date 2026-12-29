import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { SystemConstants } from '@fromcode119/core/client';
import { IGuestFile } from '@fromcode119/core/process';

/**
 * Where a site's active theme is on disk: among the platform's (`<themes>/<slug>`), or the site's own
 * (`<themes>/tenants/<site>/<slug>`), as the api placed it. The one answer to that question for everything that reads
 * a theme's server files.
 *
 * A theme of the site's own is looked for under THIS site only, so no page can be drawn from another site's theme.
 * The platform's wins where both exist, as it does in the api (`ThemeDiscovery`).
 */
export class ThemeLocation {
  private constructor(
    readonly slug: string,
    /** The site that uploaded it, or `''` for one of the platform's. */
    readonly owner: string,
    readonly dir: string,
  ) {}

  static of(themesDir: string, slug: string, siteId: string): ThemeLocation {
    const shared = join(themesDir, slug);
    if (!slug || !/^[A-Za-z0-9_-]+$/.test(siteId) || existsSync(shared)) return new ThemeLocation(slug, '', shared);
    const own = join(themesDir, SystemConstants.STORAGE.TENANTS_SUBDIR, siteId, slug);
    return existsSync(own) ? new ThemeLocation(slug, siteId, own) : new ThemeLocation(slug, '', shared);
  }

  /** The theme as a render world is named by it: a site's own is told from any other of the same slug. */
  get name(): string {
    return this.owner ? `${this.owner}/${this.slug}` : this.slug;
  }

  /**
   * What a process that reads this theme is given of it. One of the platform's is read where it is. A site's own is
   * closed to every process but the app, so its process gets a copy of the parts it reads, as `{hostDir}/<slug>`.
   */
  guestFiles(parts: string[]): IGuestFile[] {
    return this.owner ? [{ name: this.slug, from: this.dir, only: parts }] : [];
  }

  /** The themes directory such a process is told, given where its files were put. */
  themesDirFor(filesDir: string, themesDir: string): string {
    return this.owner ? filesDir : themesDir;
  }
}
