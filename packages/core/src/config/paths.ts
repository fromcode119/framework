import path from 'path';
import fs from 'fs';
import { SystemConstants } from '@core/constants/system.constants';
import { EnvUtils } from '@core/utils/env-utils';
import { FrameworkRootLocator } from '@core/config/framework-root-locator';
import { UploadPaths } from '@core/config/upload-paths';

/**
 * Shared utility for resolving system paths across the framework core and CLI.
 */

export class ProjectPaths extends UploadPaths {
  /** The deployment's writable directory under the project root, and the plugins' part of it. */
  private static readonly DATA_DIR = 'data';
  private static readonly PLUGIN_DATA_DIR = 'plugins';

  /**
   * Where the FRAMEWORK's own extensions live — shipped inside the image, not installed by anyone.
   *
   * Separate from the plugins root on purpose: that one is a mount an operator owns, and a bundled
   * extension must survive whatever is (or is not) mounted there. Everything here is always present
   * and always active; nothing installs or removes it.
   */
  static getBundledPluginsDir(): string {
    const configured = String(process.env.BUNDLED_PLUGINS_DIR || '').trim();
    return ProjectPaths.resolveFromRoot(ProjectPaths.getProjectRoot(), configured || 'bundled-plugins');
  }

  static getPluginsDir(): string {
      return ProjectPaths.extensionRoot(process.env.PLUGINS_DIR, 'plugins', (dir) => FrameworkRootLocator.countPluginManifests(dir));
  }

  static getThemesDir(): string {
      return ProjectPaths.extensionRoot(process.env.THEMES_DIR, 'themes', (dir) => FrameworkRootLocator.countThemeManifests(dir));
  }

  /**
   * An extension root: the CONFIGURED directory when it exists, otherwise the best-populated fallback.
   *
   * The configured value used to be one candidate among the fallbacks, ranked by how many manifests
   * each held — so in a checkout beside the real `plugins/`/`themes/` trees, an explicit
   * `PLUGINS_DIR`/`THEMES_DIR` lost to them silently. A build meant for a sandbox wrote into the real
   * tree, and a test's own themes root was ignored for the real one. A setting the operator made is
   * the answer; ranking only chooses among the guesses made when there is none.
   */
  private static extensionRoot(configured: string | undefined, name: string, countManifests: (dir: string) => number): string {
    const root = ProjectPaths.getProjectRoot();
    const explicit = String(configured || '').trim();
    if (explicit) {
      const dir = ProjectPaths.resolveFromRoot(root, explicit);
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) return dir;
    }
    const isDev = FrameworkRootLocator.isFrameworkRoot(root);
    const candidates = [isDev ? `../../${name}` : null, isDev ? `../${name}` : null, name]
      .filter((value): value is string => value !== null)
      .map((value) => ProjectPaths.resolveFromRoot(root, value));

    const deduped = Array.from(new Set(candidates));
    const ranked = deduped
      .map((dir) => ({ dir, manifests: countManifests(dir) }))
      .filter((item) => item.manifests > 0)
      .sort((a, b) => b.manifests - a.manifests);
    if (ranked.length > 0) return ranked[0].dir;

    const existing = deduped.find((dir) => fs.existsSync(dir) && fs.statSync(dir).isDirectory());
    if (existing) return existing;

    return path.resolve(root, name);
  }


  /**
   * Where a SITE's own uploaded themes live: `<themes root>/tenants/<tenantId>`.
   *
   * The platform's themes stay where they have always been, directly under the root. A site's are one
   * level down, under a directory named for it, so the two can never collide on disk and a site's
   * artifacts can be removed with the site itself.
   *
   * Framework-owned path resolution, for the reason {@link withTenantSubdirectory} already gives: a
   * hand-built relative path has broken every image on this platform once. The tenant id is validated
   * here rather than trusted, and an id that fails validation resolves to NO tenant directory rather
   * than to something adjacent.
   */
  static getThemesDirFor(tenantId: string): string {
    return ProjectPaths.tenantArtifactDir(ProjectPaths.getThemesDir(), tenantId);
  }

  /**
   * A site's OWN themes directory, for writing or deleting under. `getThemesDirFor` answers a malformed
   * id with the PLATFORM root (never a path built from rejected text); acting there would place a site's
   * theme among the platform's, or delete the platform's theme of that name. So that answer is refused.
   */
  static requireSiteThemesDir(tenantId: string): string {
    const dir = ProjectPaths.getThemesDirFor(tenantId);
    if (path.resolve(dir) === path.resolve(ProjectPaths.getThemesDir())) {
      throw new Error('This site has no directory of its own for themes.');
    }
    return dir;
  }

  /** Where a SITE's own uploaded plugins live: `<plugins root>/tenants/<tenantId>`. See {@link getThemesDirFor}. */
  static getPluginsDirFor(tenantId: string): string {
    return ProjectPaths.tenantArtifactDir(ProjectPaths.getPluginsDir(), tenantId);
  }

  /**
   * A SITE's own uploads directory under an uploads root: `<root>/tenants/<tenantId>`. Every file
   * uploaded inside a site is written here, and `/uploads` serves from here before the shared root.
   *
   * `null` for an id that cannot be a single path segment — never the root itself, unlike the
   * artifact directories above, because callers copy this directory into archives and DELETE it.
   */
  static siteUploadsDir(uploadsRoot: string, tenantId: string): string | null {
    const tenant = String(tenantId ?? '').trim();
    if (!tenant || !/^[A-Za-z0-9_-]+$/.test(tenant)) return null;
    return path.join(ProjectPaths.tenantArtifactsRoot(uploadsRoot), tenant);
  }

  /** The directory holding every site's artifacts under a root — the one `tenants/` level itself. */
  static tenantArtifactsRoot(base: string): string {
    return path.join(base, SystemConstants.STORAGE.TENANTS_SUBDIR);
  }

  /**
   * Is this a directory entry that holds SITES' artifacts rather than an artifact itself?
   *
   * Discovery walks the root looking for theme/plugin directories, and `tenants/` is not one — it is
   * the container for every site's. Asked as a named question rather than compared inline, so the
   * scanners do not each carry their own copy of the literal.
   */
  static isTenantArtifactsDir(name: string): boolean {
    return name === SystemConstants.STORAGE.TENANTS_SUBDIR;
  }

  /**
   * `<base>/tenants/<tenantId>`, or `<base>` itself when the id is missing or malformed.
   *
   * Falling back to the base is the same choice {@link withTenantSubdirectory} makes, and it is the
   * safe one HERE too: a rejected id must never produce a path built from the rejected text.
   */
  private static tenantArtifactDir(base: string, tenantId: string): string {
    const tenant = String(tenantId ?? '').trim();
    if (!tenant || !/^[A-Za-z0-9_-]+$/.test(tenant)) return base;
    return path.join(ProjectPaths.tenantArtifactsRoot(base), tenant);
  }

  static getAppearancesDir(): string {
      const root = ProjectPaths.getProjectRoot();
      const isDev = FrameworkRootLocator.isFrameworkRoot(root);
      // APPEARANCE_DIR is the ONE name for this root — declared per service in compose, exactly as
      // PLUGINS_DIR and THEMES_DIR are. A SHARED_APPEARANCE_DIR used to be consulted first, which
      // meant the same directory had two names and a deployment could set either (or, worse, one
      // each on two services) with nothing to say so. The relative guesses below are the fallback for
      // a checkout that declares nothing.
      const candidates = [
        process.env.APPEARANCE_DIR,
        isDev ? '../../appearance' : null,
        isDev ? '../appearance' : null,
        'appearance'
      ]
        .filter((value): value is string | null => value !== null && Boolean(String(value || '').trim()))
        .map((value) => ProjectPaths.resolveFromRoot(root, value as string));

      const deduped = Array.from(new Set(candidates));
      const ranked = deduped
        .map((dir) => ({ dir, manifests: FrameworkRootLocator.countAppearanceManifests(dir) }))
        .filter((item) => item.manifests > 0)
        .sort((a, b) => b.manifests - a.manifests);
      if (ranked.length > 0) return ranked[0].dir;

      const existing = deduped.find((dir) => fs.existsSync(dir) && fs.statSync(dir).isDirectory());
      if (existing) return existing;

      return path.resolve(root, 'appearance');

  }

  static getPackagesDir(): string {
      // Allow explicit override via environment variable
      const packagesDir = EnvUtils.text('FROMCODE_PACKAGES_DIR');
      if (packagesDir) {
        return path.resolve(packagesDir);
      }

      const root = ProjectPaths.getProjectRoot();

      // Search upward from project root to find packages directory
      // This works both in framework monorepo and in standalone apps
      const candidates = [
        path.resolve(root, 'packages'),
        path.resolve(root, '..', 'packages'),
        path.resolve(root, '..', '..', 'packages'),
      ];

      for (const candidate of candidates) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
          // Verify it's actually a packages directory by checking for core package
          const corePath = path.join(candidate, 'core');
          if (fs.existsSync(corePath) && fs.statSync(corePath).isDirectory()) {
            return candidate;
          }
        }
      }

      // Default fallback
      return path.resolve(root, 'packages');

  }

  static getRepositoryRoot(): string {
      return ProjectPaths.getProjectRoot();

  }

  /**
   * The deployment's own writable directory — `<root>/data`.
   *
   * Already mounted in every topology because the build agent clones into it and backups stage there;
   * its compose comment says outright that its contents are the deployment's and must survive an
   * image upgrade. That is exactly the property generated secrets need, which is why they live here
   * rather than in a directory of their own that an operator would have to know to mount.
   *
   * Deliberately NOT overridable by an environment variable. The whole point of the work this serves
   * is to stop requiring env to run the platform, and a knob that exists only so a test can redirect
   * a write is a control nobody asked for — callers that need another directory are given one.
   */
  static getDataDir(projectRoot: string = ProjectPaths.getProjectRoot()): string {
      return ProjectPaths.resolveFromRoot(projectRoot, ProjectPaths.DATA_DIR);
  }

  /**
   * A plugin's own writable directory — `<data>/plugins/<slug>`, the only place its process may write
   * (the spawner makes it that plugin's user's, and nobody else's).
   */
  /**
   * A plugin's own data directory. A SITE's plugin keeps its data under `tenants/<site>/`, apart from the
   * platform's plugins, so the sandbox it runs in can be given its sites' data and nothing else.
   */
  /** `<data>/plugins` — the parent of every plugin's data directory, and of the sites' own (`tenants/<site>`). */
  static getPluginDataRoot(projectRoot: string = ProjectPaths.getProjectRoot()): string {
      return path.join(ProjectPaths.getDataDir(projectRoot), ProjectPaths.PLUGIN_DATA_DIR);
  }

  static getPluginDataDir(slug: string, projectRoot: string = ProjectPaths.getProjectRoot(), ownerTenantId?: string | null): string {
      return path.join(ProjectPaths.getDataDir(projectRoot), ProjectPaths.PLUGIN_DATA_DIR, ...ProjectPaths.ownerSegments(ownerTenantId), slug);
  }

  /** The same directory as a path relative to the project root — what `context.plugin.dataDir` reports. */
  static getPluginDataPath(slug: string, ownerTenantId?: string | null): string {
      return `./${path.posix.join(ProjectPaths.DATA_DIR, ProjectPaths.PLUGIN_DATA_DIR, ...ProjectPaths.ownerSegments(ownerTenantId), slug)}`;
  }

  private static ownerSegments(ownerTenantId?: string | null): string[] {
      const owner = String(ownerTenantId ?? '').trim();
      if (!owner) return [];
      if (!/^[A-Za-z0-9_-]+$/.test(owner)) throw new Error(`refusing a plugin owner id that is not one path segment: "${owner}"`);
      return [SystemConstants.STORAGE.TENANTS_SUBDIR, owner];
  }

  static getRepositoryArtifactsDir(subDir?: string): string {
      const artifactsRoot = path.resolve(ProjectPaths.getRepositoryRoot(), 'artifacts');
      return subDir ? path.join(artifactsRoot, subDir) : artifactsRoot;

  }

}