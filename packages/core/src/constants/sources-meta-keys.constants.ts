/**
 * Platform → Sources: where it builds, what it builds and the repository token. Part of
 * `SystemConstants.META_KEY` — spread into `SystemMetaKeys.ALL` — and split out only for size.
 */
export class SourcesMetaKeys {
  static readonly ALL = {
    SOURCES_WORKSPACE_ROOT: 'sources_workspace_root',
    /**
     * The repository token every source without one of its own uses, encrypted at rest. A CREDENTIAL:
     * written only by the Sources module, never returned to any admin response; only whether it is set.
     */
    SOURCES_SHARED_GIT_TOKEN: 'sources_shared_git_token',
    /** Sources builds a commit GitHub did not merge. Off unless an operator turns it on (Settings → General). */
    SOURCES_BUILD_UNVERIFIED_COMMITS: 'sources_build_unverified_commits',
    /** How many built versions of each extension Sources keeps on disk; older ones are removed after a build. */
    SOURCES_KEEP_BUILDS: 'sources_keep_builds',
    /** Minutes between Sources' checks of its sources for new commits; 0 turns the automatic checks off. */
    SOURCES_CHECK_INTERVAL_MINUTES: 'sources_check_interval_minutes',
  } as const;
}
