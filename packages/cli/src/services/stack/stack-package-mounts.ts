import fs from 'fs';
import path from 'path';
import { StackLayout } from '@cli/services/stack/stack-layout';

/**
 * The worktree's compiled packages and its root manifest, as mounts over a released image.
 *
 * `dist` rather than `src`: the containers run the released image, which starts compiled output.
 * Mounting sources over it would change nothing, which is the kind of "verified" that is worse than not
 * checking at all. Only packages this worktree has BUILT are mounted — an empty host directory would hide
 * the image's own copy.
 */
export class StackPackageMounts {
  /** A compiled workspace package serves this. */
  static readonly OUTPUT = 'dist';
  /** The root manifest: the one file that says which version of the platform is running. */
  private static readonly ROOT_MANIFEST = 'package.json';
  /** Where installed packages, and the links to the workspace's own, live. */
  private static readonly MODULES = 'node_modules';
  /** A package's manifest: its `exports` say which subpaths of the compiled output exist. */
  private static readonly MANIFEST = 'package.json';
  /**
   * A package's language packs, read from disk at runtime rather than compiled in: the api titles the pages it plans
   * from the storefront's. Without them a stack drew a page the worktree added with its title key for a title.
   */
  private static readonly LANGUAGE_PACKS = 'i18n';

  constructor(private readonly framework: string, private readonly layout: StackLayout) {}

  /** The workspace folder of this worktree, as its own package.json declares it. */
  get workspaces(): string {
    return path.join(this.framework, this.layout.workspaces);
  }

  mounts(): string[] {
    const built = this.built();
    const mounts = built.flatMap((pkg) => [
      `${path.join(this.workspaces, pkg, StackPackageMounts.OUTPUT)}:${this.layout.containerPackage(pkg, StackPackageMounts.OUTPUT)}`,
      ...this.manifestMount(pkg),
      ...this.languagePackMount(pkg),
    ]);
    return [...mounts, ...(built.length ? this.linkMount() : []), ...this.versionMount()];
  }

  /**
   * The worktree's links to its own workspace packages (`node_modules/<scope>`), read-only, over the image's. A package
   * added since the image was built has no link in the image, so its mounted `dist` could not be imported by name: the
   * api of v0.2.767 could not load a package that release did not have. The links are relative
   * (`../../<workspaces>/<name>`), so in the container each one names the package folder there.
   */
  private linkMount(): string[] {
    const scope = this.scope();
    const host = scope ? path.join(this.framework, StackPackageMounts.MODULES, scope) : '';
    return host && fs.existsSync(host) ? [`${host}:${this.layout.containerRoot}/${StackPackageMounts.MODULES}/${scope}:ro`] : [];
  }

  /** The scope the workspace packages are named under, from the root manifest's own name (`@scope/…`); '' when unscoped. */
  private scope(): string {
    const file = path.join(this.framework, StackPackageMounts.ROOT_MANIFEST);
    if (!fs.existsSync(file)) return '';
    const name = String((JSON.parse(fs.readFileSync(file, 'utf8')) as { name?: unknown }).name ?? '');
    return name.startsWith('@') && name.includes('/') ? name.slice(0, name.indexOf('/')) : '';
  }

  /**
   * The manifest of a package whose `dist` is mounted, read-only. Compiled output from the worktree can import a
   * subpath the image's own manifest does not export yet; with the image's manifest that import fails.
   */
  private manifestMount(pkg: string): string[] {
    const host = path.join(this.workspaces, pkg, StackPackageMounts.MANIFEST);
    return fs.existsSync(host) ? [`${host}:${this.layout.containerPackage(pkg, StackPackageMounts.MANIFEST)}:ro`] : [];
  }

  /** The language packs of a package whose `dist` is mounted, read-only, when it keeps them beside its compiled output. */
  private languagePackMount(pkg: string): string[] {
    const host = path.join(this.workspaces, pkg, StackPackageMounts.LANGUAGE_PACKS);
    return fs.existsSync(host) ? [`${host}:${this.layout.containerPackage(pkg, StackPackageMounts.LANGUAGE_PACKS)}:ro`] : [];
  }

  /** Every workspace package this worktree has actually built. */
  private built(): string[] {
    if (!fs.existsSync(this.workspaces)) return [];
    return fs.readdirSync(this.workspaces).filter((name) => fs.existsSync(path.join(this.workspaces, name, StackPackageMounts.OUTPUT))).sort();
  }

  /**
   * The worktree's root manifest over the image's. The platform reads its own version from that file;
   * without this the containers run the worktree's code and report the IMAGE's version, so every plugin
   * needing a newer core is held as "needs a newer platform" on a stack running exactly that core.
   * Read-only: a container must never rewrite a worktree's manifest.
   */
  private versionMount(): string[] {
    const host = path.join(this.framework, StackPackageMounts.ROOT_MANIFEST);
    return fs.existsSync(host) ? [`${host}:${this.layout.containerRoot}/${StackPackageMounts.ROOT_MANIFEST}:ro`] : [];
  }
}
