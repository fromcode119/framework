import semver from 'semver';
import { PlatformSettingsService } from '@core/management/platform-settings-service';
import { FrameworkReleaseDefaults } from '@core/management/framework-release-defaults';
import { SystemConstants } from '@core/constants/system.constants';
import { ChangelogNotes } from '@core/management/changelog-notes';
import { ReleaseFetchCache } from '@core/management/release-fetch-cache';

/**
 * Where the framework's own releases come from when no marketplace is configured.
 *
 * A deployment with no marketplace could not answer "is there a newer version" at all — the Updates
 * screen said "Latest Registry Version: Unknown" and called it a failed check, which is indistinguishable
 * from being up to date. The framework publishes its releases as tags on its own repository, so that
 * is the source of last resort: it is the same place the images are built from.
 *
 * The repository is a SETTING, resolved through the platform settings service like every other
 * configurable value, so an operator running their own fork points this at theirs and can see what
 * it is pointed at. `FRAMEWORK_REPOSITORY` in the environment does the same for a deployment that
 * configures itself that way.
 */
export class FrameworkReleaseSource {
  /**
   * TAGS, not releases.
   *
   * The release pipeline tags each version first and creates its GitHub Release only after the images
   * are published, and older versions have no Release at all, so a check built on
   * `/releases/latest` would miss versions — and reported "unknown" forever before Releases existed,
   * the exact failure this class exists to remove. Every version has a tag, so tags are what it reads.
   */
  private static readonly TAGS_API = 'https://api.github.com/repos';

  /** Raw files of a tag — the CHANGELOG.md the notes are read from. Public repository, no token. */
  private static readonly RAW_FILES = 'https://raw.githubusercontent.com';

  /**
   * The registry the release pipeline pushes each tag's images to, as `<repository>-<service>`.
   *
   * The tag exists minutes before its images do — the pipeline tags first and builds after. An
   * installation that read the tag alone was offered the version, tried to pull it, found nothing, and
   * recorded a failed update it never retried. A version is released when its images can be pulled.
   */
  private static readonly IMAGE_REGISTRY = 'https://ghcr.io';

  /** The api image is pushed by the same build as every other service, so its manifest stands for the set. */
  private static readonly PROBE_SERVICE = 'api';

  /** One page is a decade of releases at this cadence, and ordering is by semver, not by position. */
  private static readonly PAGE_SIZE = 100;

  private static readonly TIMEOUT_MS = 8000;

  /** Each pending release costs one more request for its notes; a long-neglected install is capped. */
  private static readonly MAX_PENDING = 10;

  /**
   * How long the list of tags is trusted. It is what tells an installation that a release exists, so
   * it decides how soon an update starts; at two minutes the updater asks GitHub 30 times an hour,
   * half the unauthenticated allowance, leaving the rest for release notes.
   */
  static readonly TAGS_MS = 2 * 60 * 1000;

  /**
   * How long "this tag's images are not published yet" is trusted. The registry is not GitHub's API
   * and has no hourly allowance, and a tag is only unpublished during the minutes its images build.
   */
  static readonly UNPUBLISHED_MS = 60 * 1000;

  static async repository(): Promise<string> {
    return PlatformSettingsService.resolve(
      process.env.FRAMEWORK_REPOSITORY,
      SystemConstants.META_KEY.FRAMEWORK_REPOSITORY,
      FrameworkReleaseDefaults.REPOSITORY,
    );
  }

  /**
   * The newest published release, or `''` when the source cannot answer.
   *
   * An unreachable registry and a registry reporting no releases are DIFFERENT answers, and the
   * caller needs to tell them apart — an empty string here means "could not read", never "nothing
   * newer exists".
   */
  static async latestVersion(): Promise<string> {
    const repository = await FrameworkReleaseSource.repository();
    if (!repository) return '';

    const tags = await FrameworkReleaseSource.publishedTags(repository);
    return FrameworkReleaseSource.highest(tags.map((tag) => String(tag?.name || '')));
  }

  /**
   * The highest version among the tags, by SEMVER rather than by the order GitHub returned them.
   *
   * GitHub lists tags newest-commit-first, which is not the same as highest-version: a patch tagged
   * on an older branch would otherwise be offered as an upgrade over a newer minor. Pre-releases are
   * excluded — an installation is not offered a release candidate as its update.
   */
  static highest(tags: string[]): string {
    const versions = tags
      .map((tag) => FrameworkReleaseSource.normalize(tag))
      .filter((version) => Boolean(semver.valid(version)) && semver.prerelease(version) === null);
    return versions.sort(semver.rcompare)[0] || '';
  }

  /**
   * Every version newer than the installed one, newest first, each with what changed in it.
   *
   * "Update to v0.2.16" tells an operator nothing about what they are agreeing to, and one release
   * behind is not the same decision as five. The notes are the project's own CHANGELOG.md section for
   * that version — one request for the newest tag's file covers every version before it. A version the
   * changelog does not mention falls back to the RELEASE COMMIT's own message; a release that said
   * nothing in either place shows nothing, never a generated summary and never a stand-in.
   */
  static async pending(currentVersion: string): Promise<Array<{ version: string; notes: string; breaking: boolean }>> {
    const repository = await FrameworkReleaseSource.repository();
    if (!repository || !semver.valid(currentVersion)) return [];

    const tags = await FrameworkReleaseSource.publishedTags(repository);
    const newer = tags
      .filter((tag) => {
        const version = FrameworkReleaseSource.normalize(String(tag?.name || ''));
        return Boolean(semver.valid(version))
          && semver.prerelease(version) === null
          && semver.gt(version, currentVersion);
      })
      .slice(0, FrameworkReleaseSource.MAX_PENDING);
    if (!newer.length) return [];

    const newest = [...newer].sort((a, b) => semver.rcompare(
      FrameworkReleaseSource.normalize(String(a?.name || '')),
      FrameworkReleaseSource.normalize(String(b?.name || '')),
    ))[0];
    const changelog = await FrameworkReleaseSource.readText(`${FrameworkReleaseSource.RAW_FILES}/${repository}/${String(newest?.name || '')}/CHANGELOG.md`);

    const described = await Promise.all(newer.map(async (tag) => {
      const version = FrameworkReleaseSource.normalize(String(tag?.name || ''));
      return {
        version,
        notes: ChangelogNotes.section(changelog, version)
          || await FrameworkReleaseSource.notesFor(repository, String((tag?.commit as any)?.sha || '')),
        breaking: ChangelogNotes.isBreaking(changelog, version),
      };
    }));

    return described.sort((a, b) => semver.rcompare(a.version, b.version));
  }

  /**
   * The release commit's message, minus its subject line.
   *
   * The subject is `chore: 0.2.16` — the version, which the reader already has. The body is what was
   * written about the release, and it is returned verbatim.
   */
  private static async notesFor(repository: string, sha: string): Promise<string> {
    if (!sha) return '';
    const commit = await FrameworkReleaseSource.readJson(`${FrameworkReleaseSource.TAGS_API}/${repository}/commits/${sha}`);
    const message = String((commit as any)?.commit?.message || '');
    return message.split('\n').slice(1).join('\n').trim();
  }

  /** The repository's tags, or `null` when GitHub did not answer — never an empty list standing in for one. */
  private static async fetchTags(repository: string): Promise<Array<Record<string, unknown>> | null> {
    const url = `${FrameworkReleaseSource.TAGS_API}/${repository}/tags?per_page=${FrameworkReleaseSource.PAGE_SIZE}`;
    const tags = await ReleaseFetchCache.remember(`json:${url}`, () => FrameworkReleaseSource.fetchJson(url), Date.now, {
      hitMs: FrameworkReleaseSource.TAGS_MS,
      missMs: FrameworkReleaseSource.TAGS_MS,
    });
    return Array.isArray(tags) ? tags : null;
  }

  /**
   * The tags whose images have been published. Only the highest few are probed — an older tag is
   * either already installed or long since published, and probing a hundred costs a hundred requests.
   */
  private static async publishedTags(repository: string): Promise<Array<Record<string, unknown>>> {
    const tags = (await FrameworkReleaseSource.fetchTags(repository) ?? [])
      .filter((tag) => {
        const version = FrameworkReleaseSource.normalize(String(tag?.name || ''));
        return Boolean(semver.valid(version)) && semver.prerelease(version) === null;
      })
      .sort((a, b) => semver.rcompare(
        FrameworkReleaseSource.normalize(String(a?.name || '')),
        FrameworkReleaseSource.normalize(String(b?.name || '')),
      ))
      .slice(0, FrameworkReleaseSource.MAX_PENDING);
    const published = await Promise.all(tags.map((tag) => FrameworkReleaseSource.imagesPublished(repository, String(tag?.name || ''))));
    return tags.filter((_tag, index) => published[index]);
  }

  /**
   * Whether `tag`'s images can be pulled. An unpublished tag and an unreachable registry both answer
   * no: offering a version that cannot be pulled is the failure this exists to stop, and a "no" is
   * remembered for the short time only, so the version appears minutes after its images do.
   */
  static async imagesPublished(repository: string, tag: string): Promise<boolean> {
    const image = `${repository.toLowerCase()}-${FrameworkReleaseSource.PROBE_SERVICE}`;
    const found = await ReleaseFetchCache.remember(`image:${image}:${tag}`, async () => {
      const token = await FrameworkReleaseSource.fetchJson(`${FrameworkReleaseSource.IMAGE_REGISTRY}/token?scope=repository:${image}:pull`);
      const bearer = String((token as any)?.token || '');
      if (!bearer) return null;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FrameworkReleaseSource.TIMEOUT_MS);
      try {
        const response = await fetch(`${FrameworkReleaseSource.IMAGE_REGISTRY}/v2/${image}/manifests/${tag}`, {
          method: 'HEAD',
          headers: {
            Authorization: `Bearer ${bearer}`,
            Accept: 'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.docker.distribution.manifest.v2+json, application/vnd.oci.image.manifest.v1+json',
          },
          signal: controller.signal,
        });
        return response.ok ? true : null;
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }, Date.now, { missMs: FrameworkReleaseSource.UNPUBLISHED_MS });
    return found === true;
  }

  /**
   * Asks again on the next read: the list of tags and every "not yet" — what an operator pressing
   * "Check for updates" expects to be looked up now, not answered from memory.
   */
  static refresh(): void {
    ReleaseFetchCache.refresh();
  }

  /** Whether the release source answered the last time it was asked (remembered, not re-asked). */
  static async reachable(): Promise<boolean> {
    const repository = await FrameworkReleaseSource.repository();
    return Boolean(repository) && (await FrameworkReleaseSource.fetchTags(repository)) !== null;
  }

  /** One place that talks to the API, so the timeout and the "unreachable means empty" rule are one rule. */
  private static async readJson(url: string): Promise<unknown> {
    return ReleaseFetchCache.remember(`json:${url}`, () => FrameworkReleaseSource.fetchJson(url));
  }

  private static async fetchJson(url: string): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FrameworkReleaseSource.TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      });
      if (!response.ok) return null;
      return await response.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** A text file, or `''` when it cannot be read — the same "unreachable means empty" rule as `readJson`. */
  private static async readText(url: string): Promise<string> {
    return (await ReleaseFetchCache.remember(`text:${url}`, () => FrameworkReleaseSource.fetchText(url))) ?? '';
  }

  private static async fetchText(url: string): Promise<string | null> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FrameworkReleaseSource.TIMEOUT_MS);
    try {
      const response = await fetch(url, { signal: controller.signal });
      return response.ok ? await response.text() : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** `v0.2.13` and `0.2.13` are the same release; comparisons need the bare form. */
  static normalize(tag: string): string {
    return tag.trim().replace(/^v/, '');
  }
}
