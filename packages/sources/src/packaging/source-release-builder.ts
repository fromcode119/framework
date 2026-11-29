import * as fs from 'fs';
import { CoercionUtils } from '@fromcode119/core';
import type { BuildSourceIdentity } from '@sources/sources/build-source-identity';
import type { ISourceProvider } from '@sources/providers/interfaces/source-provider.interface';
import type { PackageBuilder } from '@sources/packaging/package-builder';
import { GitCommitProvenance } from '@sources/providers/git/git-commit-provenance';
import { BuildErrorRedactionService } from '@sources/packaging/build-error-redaction-service';

/**
 * Builds an earlier release of a source — one of its tags — so it can be installed again.
 *
 * Staged builds are kept only as far back as "Builds kept per extension" reaches; the repository keeps
 * every release. This builds the one the operator picks into the same staging the version panel already
 * installs from, and nothing else: the source's row (its revision, version, changelog) still describes
 * the tracked branch, nothing is installed, and nothing is announced, so no automatic update or pruning
 * reacts to it. Installing it is the operator's next, separate step.
 */
export class SourceReleaseBuilder {
  constructor(
    private readonly rawSource: (identity: BuildSourceIdentity) => Promise<Record<string, any> | null>,
    private readonly providerFor: (entry: { provider?: unknown }) => ISourceProvider | null,
    private readonly kindDirectory: (type: BuildSourceIdentity['type']) => string,
    private readonly packageBuilder: PackageBuilder,
    private readonly buildsUnverifiedCommits: () => Promise<boolean>,
  ) {}

  async listReleases(identity: BuildSourceIdentity): Promise<string[]> {
    const { entry, provider } = await this.resolve(identity);
    return provider.listReleases({ location: entry.gitUrl, secret: entry.gitSecret || undefined });
  }

  /** Builds `release` and returns the version it staged. */
  async buildRelease(identity: BuildSourceIdentity, release: string): Promise<{ version: string }> {
    const wanted = CoercionUtils.toString(release).trim();
    if (!wanted) throw new Error('No release was given.');
    const { entry, provider } = await this.resolve(identity);
    // Only a release the repository lists: `clone --branch` takes a branch name just as well, and an
    // unreviewed branch is not a release.
    if (!(await provider.listReleases({ location: entry.gitUrl, secret: entry.gitSecret || undefined })).includes(wanted)) {
      throw new Error(`"${wanted}" is not a release of ${identity.key}.`);
    }
    const fetched = await provider.fetchRelease({
      location: entry.gitUrl, release: wanted, secret: entry.gitSecret || undefined, slug: identity.slug, kind: this.kindDirectory(identity.type),
    });
    try {
      // The same rule as every build: only a commit GitHub merged, unless the operator allowed otherwise.
      if (!(await this.buildsUnverifiedCommits())) {
        await GitCommitProvenance.assertMergedByGitHub(fetched.directory, String(fetched.revision ?? ''), entry.gitUrl);
      }
      const pkg = await this.packageBuilder.build(fetched.directory, identity.type);
      if (pkg.slug !== identity.slug) {
        throw new Error(`Release "${wanted}" is the extension "${pkg.slug}", not "${identity.slug}".`);
      }
      return { version: pkg.version };
    } catch (err: any) {
      // The checkout's path means nothing to the operator and is gone a line later; the release name is what they chose.
      const reason = String(err?.message || err).split(fetched.directory).join('the release');
      throw new Error(`Release "${wanted}" could not be built: ${BuildErrorRedactionService.redact(reason)}`);
    } finally {
      fs.rmSync(fetched.directory, { recursive: true, force: true });
    }
  }

  private async resolve(identity: BuildSourceIdentity): Promise<{ entry: Record<string, any>; provider: ISourceProvider }> {
    const entry = await this.rawSource(identity);
    if (!entry) throw new Error(`"${identity.key}" is not a source.`);
    const provider = this.providerFor(entry);
    if (!provider) throw new Error(`"${identity.key}" is tracked with a provider this installation does not have.`);
    return { entry, provider };
  }
}
