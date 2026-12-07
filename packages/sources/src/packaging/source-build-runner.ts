import * as path from 'path';
import { IBuildResult } from '@sources/packaging/interfaces/build-result.interface';
import { BuildErrorRedactionService } from '@sources/packaging/build-error-redaction-service';
import { BuildSourceIdentity } from '@sources/sources/build-source-identity';
import { BuiltPackageInstaller } from '@sources/packaging/built-package-installer';
import { ExtensionScope } from '@fromcode119/core';
import { GitUrlPolicy } from '@sources/providers/git/git-url-policy';
import { GitCommitProvenance } from '@sources/providers/git/git-commit-provenance';
import { SourceProviders } from '@sources/providers/source-providers';
import { IPackageBuiltEvent } from '@sources/packaging/interfaces/package-built-event.interface';
import { ISourceProvider } from '@sources/providers/interfaces/source-provider.interface';
import { PackageBuilder } from '@sources/packaging/package-builder';
import { SourcePackagePublication } from '@sources/packaging/source-package-publication';

/**
 * Runs ONE build: fetch from the provider, pack it, record what happened, and announce it.
 *
 * The long, fallible half. Every step can fail against a remote, so the outcome is RECORDED on the
 * source row either way — a failed build must leave a readable reason on the row rather than only in
 * a log, because the screen that shows sources is the only place anyone looks.
 *
 * Split out of `BuildService`, which now decides WHICH sources to build and leaves the building here.
 */
export class SourceBuildRunner {
  constructor(
    private readonly db: any,
    private readonly logger: any,
    private readonly buildsSlug: string,
    private readonly packageBuilder: PackageBuilder,
    private readonly builtPackageInstaller: BuiltPackageInstaller,
    private readonly emitPackageBuilt: (event: IPackageBuiltEvent) => void,
    private readonly providerFor: (entry: { provider?: unknown }) => ISourceProvider | null,
    private readonly resolveSourceDirectory: (...args: any[]) => any,
    private readonly resolvePackageArtifact: (...args: any[]) => any,
    private readonly buildsUnverifiedCommits: () => Promise<boolean> = async () => false,
    private readonly publication?: SourcePackagePublication,
  ) {}

  /**
   * Builds in progress, by source. A source has ONE checkout directory, so two builds of it at once
   * race on it — measured on production: two overlapping requests for one plugin, and one failed with
   * `ENOTEMPTY: directory not empty, rmdir …/.git/objects/35` while the other succeeded. A double click
   * on Build, or an automatic update overlapping a manual one, does exactly that. A second request
   * for a source that is already building now waits for that build and gets its result.
   */
  private static readonly inFlight = new Map<string, Promise<IBuildResult>>();

  async buildOne(type: ExtensionScope, entry: any): Promise<IBuildResult> {
    const key = `${String(type)}:${String(entry?.slug ?? '')}`;
    const running = SourceBuildRunner.inFlight.get(key);
    if (running) {
      this.logger.info(`A build of ${entry?.slug} is already running; this request waits for it instead of starting another.`);
      return running;
    }
    const build = this.runBuild(type, entry).finally(() => SourceBuildRunner.inFlight.delete(key));
    SourceBuildRunner.inFlight.set(key, build);
    return build;
  }

  private async runBuild(type: ExtensionScope, entry: any): Promise<IBuildResult> {
    const { slug, gitUrl, branch } = entry;
    const gitToken = entry.gitSecret;

    // A stored row is untrusted input. It may predate the transport allow-list, or have been written
    // through a path that skipped it, so the URL is re-asserted immediately before anything runs git.
    // Refusing here rather than inside GitSyncService means the refusal is recorded on the build row
    // and shown in the admin, instead of surfacing as an opaque git failure.
    try {
      GitUrlPolicy.assertAllowed(gitUrl);
    } catch (err: any) {
      const message = String(err?.message || err);
      await this.upsertBuildRecord(slug, type, gitUrl, branch, {
        last_build_at: new Date().toISOString(),
        last_build_status: 'failed',
        last_error: message,
      });
      return { slug, type, success: false, error: message };
    }

    this.logger.info(`Starting build pipeline for ${slug} (${branch})`);

    await this.upsertBuildRecord(slug, type, gitUrl, branch, { last_build_status: 'building', last_error: '' });

    try {
      const provider = this.providerFor(entry);
      if (!provider) {
        throw new Error(
          `"${slug}" is tracked with the provider "${SourceProviders.normalize(entry.provider)}", which this `
          + 'installation does not have. Nothing was fetched — building it with a different provider would '
          + 'fetch source the operator never pointed at.',
        );
      }
      const fetched = await provider.fetch({
        location: gitUrl, ref: branch, secret: gitToken, slug, kind: this.resolveSourceDirectory(type),
      });
      const sourceDir = fetched.directory;
      const commitSha = fetched.revision || 'unknown';
      // Before anything of it runs: only a commit GitHub merged is built, unless the operator allowed
      // otherwise. A refusal is recorded on the row like any failed build, with the way out in it.
      if (!(await this.buildsUnverifiedCommits())) {
        await GitCommitProvenance.assertMergedByGitHub(sourceDir, String(fetched.revision ?? ''), gitUrl);
      }
      // Read BEFORE building: what changed is the range between what was last built and what is
      // about to be, and the record still holds the previous revision at this point.
      const changelog = await provider.changesSince({ directory: sourceDir, previousRevision: String(entry.lastCommitSha || '') });
      const pkg = await this.packageBuilder.build(sourceDir, type);

      this.emitPackageBuilt({
        type,
        slug: pkg.slug,
        version: pkg.version,
        fileName: pkg.fileName,
        manifest: pkg.manifest,
        artifactSha256: pkg.artifactSha256,
      });
      await this.upsertBuildRecord(slug, type, gitUrl, branch, {
        last_commit_sha: commitSha,
        last_build_at: new Date().toISOString(),
        last_build_status: 'success',
        last_error: '',
        version: pkg.version,
        // The vendor the built manifest declares, shown on the row beside the version.
        namespace: String((pkg.manifest as { namespace?: unknown } | null)?.namespace ?? '').trim(),
        // The core this build needs (manifest.engines.core), so the catalogue can refuse an incompatible
        // update before downloading it, not only hold it at boot.
        required_core: String((pkg.manifest as { engines?: { core?: unknown } } | null)?.engines?.core ?? '').trim(),
        // A build stages a package directory and writes no archive, so any archive NAMED here
        // belongs to an earlier build of this source. Cleared rather than left: the filename carries
        // the version, a rebuild of the same version reuses it, and a stale row would hand a
        // download a package built before the commit that was just built. Core is the exception —
        // it produces an archive and nothing else.
        file_name: pkg.fileName ?? null,
        artifactSha256: pkg.artifactSha256 ?? null,
        changelog: changelog.join('\n'),
      });

      // Every successful build, manual or scheduled, offers itself to the installer. What happens
      // next is the source's own two settings; this is just the one place a build ends.
      // The package is staged under the slug its OWN manifest declares, which is not always the source's
      // slug: an extension renamed in its repository is still recorded under the source's old slug until
      // this build ends (`followBuiltSlug`). So the artifact is looked up, installed and published by the
      // built package's slug.
      const built = BuildSourceIdentity.parse(type, pkg.slug);
      if (BuiltPackageInstaller.readFlag(entry.installAfterBuild ?? entry.install_after_build)) {
        const identity = built;
        await this.builtPackageInstaller.install(
          identity,
          await this.resolvePackageArtifact(BuildSourceIdentity.parse(type, slug), pkg.slug),
          { ...entry, type, version: pkg.version },
        );
      }

      // The source's "Publish builds to site": the package goes to that site's media library and its
      // extensions are told. The outcome is recorded either way, so the screen can say what happened.
      const publishToSite = String(entry.publishToSite ?? '').trim();
      if (publishToSite && this.publication) {
        const outcome = await this.publication.publish(built, publishToSite, pkg);
        await this.upsertBuildRecord(slug, type, gitUrl, branch, { last_publish: outcome });
      }

      // Once the renamed package is installed, the row takes the name it now builds, so the Sources
      // screen never lists a source under a slug that no longer exists anywhere else.
      const rowSlug = await this.followBuiltSlug(slug, type, pkg.slug);
      return { slug: rowSlug, type, success: true, version: pkg.version, fileName: pkg.fileName, changelog: changelog.join('\n') };
    } catch (err: any) {
      // git and npm routinely echo the remote URL and registry URLs, either of which can carry a
      // credential. This message is persisted AND rendered verbatim in the admin, so it is redacted
      // before it is stored or returned.
      const errorMsg = BuildErrorRedactionService.redact(err?.message || String(err));
      await this.upsertBuildRecord(slug, type, gitUrl, branch, {
        last_build_at: new Date().toISOString(),
        last_build_status: 'failed',
        last_error: errorMsg.substring(0, 2000),
      });
      return { slug, type, success: false, error: errorMsg };
    }
  }

  /**
   * Re-keys a source to the slug its repository's manifest now declares. Left alone when the names
   * already match, or when another source of the same kind holds that slug (two rows cannot share it).
   * Returns the slug the row carries afterwards.
   */
  private async followBuiltSlug(rowSlug: string, type: ExtensionScope, builtSlug: string): Promise<string> {
    if (!builtSlug || builtSlug === rowSlug) return rowSlug;
    const kind = String(type.value);
    if (await this.db.findOne(this.buildsSlug, { slug: builtSlug, type: kind })) return rowSlug;
    const row = await this.db.findOne(this.buildsSlug, { slug: rowSlug, type: kind });
    if (!row) return rowSlug;
    await this.db.update(this.buildsSlug, { id: row.id }, { slug: builtSlug });
    this.logger.info(`Source ${kind}/${rowSlug} now builds "${builtSlug}"; the source is renamed to match.`);
    return builtSlug;
  }

  /**
   * Writes a build's progress onto its own row.
   *
   * The lookup carries the kind: by slug alone, building a theme found — and stamped its status,
   * version and error onto — a plugin that happened to share the name.
   */
  private async upsertBuildRecord(slug: string, type: ExtensionScope, gitUrl: string, branch: string, updates: Record<string, any>): Promise<void> {
    const existing = await this.db.findOne(this.buildsSlug, { slug, type: String(type.value) });
    if (existing) {
      await this.db.update(this.buildsSlug, { id: existing.id }, updates);
    } else {
      await this.db.insert(this.buildsSlug, { slug, type: type.value, git_url: gitUrl, branch, ...updates });
    }
  }
}
