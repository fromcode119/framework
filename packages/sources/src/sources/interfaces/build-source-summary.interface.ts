import { ExtensionScope } from '@fromcode119/core';

/**
 * The API-safe projection of a build source: every field of the record EXCEPT the two secrets
 * (`gitSecret`, `gitToken`), plus two booleans saying whether each is configured. Declared
 * explicitly rather than derived — `Omit<>` is a type-level operator with no class form, and
 * spelling the fields out makes the omission visible instead of implied.
 */
export interface IBuildSourceSummary {
  slug: string;
  type: ExtensionScope;
  gitUrl: string;
  branch: string;
  id?: number | string;
  fileName?: string;
  lastBuildAt?: string;
  lastBuildStatus?: string;
  lastCommitSha?: string;
  lastError?: string;
  version?: string;
  /** The vendor the last built manifest declared; empty before its first build. */
  namespace?: string;
  /** The core the last build needs (manifest.engines.core); empty before its first build. */
  requiredCore?: string;
  /** Build when the branch moves. Off unless the operator asked for it, per source. */
  autoBuild?: boolean;
  /**
   * Replace an extension that is ALREADY installed with a newer build.
   *
   * A separate risk from installing one that is not there, so a separate switch: this is what
   * allows code currently serving a site to be swapped out.
   */
  autoUpdate?: boolean;
  /** Put each successful build in place when the extension is not installed yet. Defaults to on. */
  installAfterBuild?: boolean;
  /** The site each successful build is published to; '' when publishing is off. */
  publishToSite?: string;
  /** The outcome of the last hand-over to that site, as shown on the Sources screen. */
  lastPublish?: string;
  /** Commit subjects since the previously built revision, as the changelog for this version. */
  changelog?: string;
  hasGitSecret: boolean;
  /** Read with the token stored for every source, having none of its own. */
  usesSharedToken: boolean;
  usesEnvToken: boolean;
  [key: string]: unknown;
}
