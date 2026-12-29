import fs from 'fs';
import path from 'path';
import { IThemeManifest } from '@core/theme/interfaces/theme-manifest.interface';
import { PluginNetworkDeclaration } from '@core/plugin/consent/plugin-network-declaration';

/**
 * What a SITE is allowed to put in a theme it uploads: a whole theme, what the browser loads and what the server
 * draws its pages with, and nothing that acts on the platform.
 *
 * SERVER CODE IS ALLOWED because it never runs in a process of the platform's. A theme's server bundle (`ui-ssr/`,
 * with the packages it imports in `node_modules/`) and its templates (`ui-templates/`) are translated and drawn by
 * processes of that theme's own: a user of their own, an empty environment, no network, a bound on memory, and no
 * view of another site's theme (`SiteThemesPrivacy`). Every theme is drawn so, whoever made it, and one that fails
 * fails its own site's pages.
 *
 * WHAT IS REFUSED is what would leave that process: plugins, seeds and dependencies the platform would install,
 * modules put in the place of the platform's own, machine code, and links that lead out of the package.
 *
 * REFUSED, NOT STRIPPED. Quietly deleting half an uploaded package and reporting success would leave
 * an operator staring at a theme that renders wrong with nothing saying why — the magic this codebase
 * is not allowed to have. The upload fails and names every reason.
 */
export class TenantThemePackagePolicy {

  /** Directories that hold extensions the platform would install. */
  private static readonly FORBIDDEN_DIRS = ['plugins', 'bundled-plugins'] as const;

  /** Manifest keys that ask the platform to DO something at install time, rather than describing the theme. */
  private static readonly FORBIDDEN_MANIFEST_KEYS = ['bundledPlugins', 'dependencies', 'seeds', 'runtimeModules'] as const;

  /** Native addons are machine code, which no process here loads for a site's theme. */
  private static readonly FORBIDDEN_EXTENSIONS = ['.node'] as const;

  /** What a built theme is made of; anything else in the archive is read by nothing. */
  private static readonly ALLOWED_ROOTS = ['node_modules', 'public', 'ui', 'ui-ssr', 'ui-templates'] as const;
  private static readonly CONTENTS = `theme.json, ${TenantThemePackagePolicy.ALLOWED_ROOTS.map((name) => `${name}/`).join(', ')}`;

  /**
   * Every reason this package may not be installed for a site. Empty means it may.
   *
   * Collected rather than thrown one at a time, so an uploader fixing their package sees the whole
   * list instead of discovering it one failed upload at a time.
   */
  static violations(contentDir: string, manifest: IThemeManifest): string[] {
    return [
      ...TenantThemePackagePolicy.forbiddenDirViolations(contentDir),
      ...TenantThemePackagePolicy.manifestViolations(manifest),
      ...TenantThemePackagePolicy.networkViolations(manifest),
      ...TenantThemePackagePolicy.fileViolations(contentDir),
    ];
  }

  /**
   * A site's theme names each outside host its pages use; its storefront may reach only those. A
   * declaration that is not a list of host names would quietly allow nothing, so it is refused.
   */
  private static networkViolations(manifest: IThemeManifest): string[] {
    const network = (manifest as unknown as { network?: { hosts?: unknown; any?: unknown } }).network;
    if (network === undefined || network === null) return [];
    const found: string[] = [];
    if (network.any !== undefined) found.push('declares "network.any" — a site\'s theme names each outside host it uses in "network.hosts".');
    const hosts = network.hosts === undefined ? [] : network.hosts;
    if (!Array.isArray(hosts)) return [...found, 'declares "network.hosts" that is not a list of host names.'];
    const invalid = hosts.filter((host) => !PluginNetworkDeclaration.isHost(String(host ?? '')));
    if (invalid.length) found.push(`declares "network.hosts" entries that are not host names: ${invalid.map(String).join(', ')}.`);
    return found;
  }

  private static forbiddenDirViolations(contentDir: string): string[] {
    const found: string[] = [];
    for (const name of TenantThemePackagePolicy.FORBIDDEN_DIRS) {
      if (!fs.existsSync(path.join(contentDir, name))) continue;
      found.push(`contains "${name}/", which a site's theme may not ship.`);
    }
    return found;
  }

  private static manifestViolations(manifest: IThemeManifest): string[] {
    const found: string[] = [];
    for (const key of TenantThemePackagePolicy.FORBIDDEN_MANIFEST_KEYS) {
      const value = (manifest as unknown as Record<string, unknown>)[key];
      if (value === undefined || value === null) continue;
      if (Array.isArray(value) && value.length === 0) continue;
      if (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0) continue;
      if (typeof value === 'string' && !value.trim()) continue;
      found.push(TenantThemePackagePolicy.manifestReason(key));
    }
    return found;
  }

  private static manifestReason(key: (typeof TenantThemePackagePolicy.FORBIDDEN_MANIFEST_KEYS)[number]): string {
    if (key === 'seeds') return 'declares "seeds" — installing a site\'s theme writes no rows to the database.';
    if (key === 'runtimeModules') {
      return 'declares "runtimeModules" — a site\'s theme cannot replace the modules the platform provides.';
    }
    return `declares "${key}", which installs code onto the platform; a site's theme may not.`;
  }

  /**
   * Walks the package for what a built theme is not made of.
   *
   * SYMLINKS ARE REFUSED ANYWHERE, including ones that resolve inside the package. The archive
   * extractor already blocks traversal on the way in, and this is the second question: a link that is
   * innocent at install time still points wherever it points when the asset route later reads through
   * it, and "themes/tenants/acme/x/logo.png -> /app/.env" is a file the browser would be served.
   */
  private static fileViolations(contentDir: string): string[] {
    const found: string[] = [];
    const walk = (dir: string, relative: string): void => {
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        found.push(`could not be read at "${relative || '.'}".`);
        return;
      }
      for (const entry of entries) {
        const entryRelative = relative ? path.join(relative, entry.name) : entry.name;
        if (entry.isSymbolicLink()) {
          found.push(`contains a symbolic link at "${entryRelative}"; an uploaded theme is plain files.`);
          continue;
        }
        if (entry.isDirectory()) {
          if (!relative && (TenantThemePackagePolicy.FORBIDDEN_DIRS as readonly string[]).includes(entry.name)) {
            continue;
          }
          if (!relative && !(TenantThemePackagePolicy.ALLOWED_ROOTS as readonly string[]).includes(entry.name)) {
            found.push(`contains "${entry.name}/" — a site's theme may contain only ${TenantThemePackagePolicy.CONTENTS}.`);
            continue;
          }
          walk(path.join(dir, entry.name), entryRelative);
          continue;
        }
        if (!relative && entry.name !== 'theme.json') {
          found.push(`contains "${entry.name}" — a site's theme may contain only ${TenantThemePackagePolicy.CONTENTS}.`);
          continue;
        }
        const extension = path.extname(entry.name).toLowerCase();
        if ((TenantThemePackagePolicy.FORBIDDEN_EXTENSIONS as readonly string[]).includes(extension)) {
          found.push(`contains a native binary at "${entryRelative}".`);
        }
      }
    };
    walk(contentDir, '');
    return found;
  }

  /** Total size of the package on disk, for the quota the caller enforces. Symlinks are not followed. */
  static byteSize(contentDir: string): number {
    let total = 0;
    const walk = (dir: string): void => {
      let entries: fs.Dirent[] = [];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (entry.isSymbolicLink()) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) { walk(full); continue; }
        try { total += fs.statSync(full).size; } catch { /* vanished mid-walk; it contributes nothing */ }
      }
    };
    walk(contentDir);
    return total;
  }
}
