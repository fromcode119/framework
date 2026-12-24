import { BuildSourceIdentity } from '@sources/sources/build-source-identity';

/** What saving the shared token asks for. A pasted token wins over one taken from a source. */
export interface ISharedGitTokenSaveInput {
  token: string;
  /** Take the token this source already holds, so nobody has to paste it again. */
  fromSource: BuildSourceIdentity | null;
  /** Every source the shared token can read gives up its own copy. */
  useEverywhere: boolean;
}
