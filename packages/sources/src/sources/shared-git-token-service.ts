import { CoercionUtils } from '@fromcode119/core';
import { ISourceProvider } from '@sources/providers/interfaces/source-provider.interface';
import { BuildSourceIdentity } from '@sources/sources/build-source-identity';
import { BuildSourceService } from '@sources/sources/build-source-service';
import { ISharedGitTokenSaveInput } from '@sources/sources/interfaces/shared-git-token-save-input.interface';
import { SharedGitTokenStore } from '@sources/sources/shared-git-token-store';

/**
 * Setting the shared repository token, and moving sources onto it.
 *
 * A source gives up its own token only after the shared one has READ its repository: dropping the
 * working copy first would turn one narrow token into every build failing.
 */
export class SharedGitTokenService {
  /** Repositories asked at once; each question is a network call to the git host. */
  private static readonly CHECKS_AT_ONCE = 8;

  constructor(
    readonly store: SharedGitTokenStore,
    private readonly sources: BuildSourceService,
    private readonly providers: (key: string) => ISourceProvider | null,
  ) {}

  async status(): Promise<Record<string, unknown>> {
    return { stored: await this.store.isStored() };
  }

  async save(input: ISharedGitTokenSaveInput): Promise<Record<string, unknown>> {
    const token = input.token || (input.fromSource ? await this.sources.readOwnToken(input.fromSource) : '');
    if (input.fromSource && !token) throw new Error(`"${input.fromSource.key}" has no token of its own to take.`);
    if (token) await this.store.write(token);
    else if (!(await this.store.isStored())) throw new Error('Paste a token, or choose a source to take it from.');

    const kept = input.useEverywhere ? await this.moveSources() : [];
    return { ...(await this.status()), kept };
  }

  async remove(): Promise<Record<string, unknown>> {
    await this.store.clear();
    return this.status();
  }

  /** Moves every source the shared token can read; answers with the ones that kept their own. */
  private async moveSources(): Promise<string[]> {
    const shared = await this.store.read();
    const own = (await this.sources.listSanitizedSources()).filter((source) => source.hasGitSecret);
    const kept: string[] = [];
    for (let start = 0; start < own.length; start += SharedGitTokenService.CHECKS_AT_ONCE) {
      await Promise.all(own.slice(start, start + SharedGitTokenService.CHECKS_AT_ONCE).map(async (source) => {
        const identity = BuildSourceIdentity.parse(source.type, source.slug);
        const provider = this.providers(CoercionUtils.toString(source.provider));
        const revision = await provider?.headRevision({ location: source.gitUrl, ref: source.branch, secret: shared }).catch(() => null);
        if (revision) await this.sources.clearOwnToken(identity);
        else kept.push(identity.key);
      }));
    }
    return kept.sort();
  }
}
