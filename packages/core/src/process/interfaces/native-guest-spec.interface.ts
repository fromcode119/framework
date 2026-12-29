import { IGuestFile } from '@core/process/interfaces/guest-file.interface';
import { IGuestIdentity } from '@core/process/interfaces/guest-identity.interface';
import { IGuestResourceLimits } from '@core/process/interfaces/guest-resource-limits.interface';
import { ISpawnerGuestLabel } from '@core/process/interfaces/spawner-guest-label.interface';

/**
 * A guest that is a native program rather than a Node script. It gets no channel to the host: it serves
 * on a socket of its own in its `socketDir`, which only the host can reach. Everything else holds as for
 * a Node guest: empty environment, its own user, its own writable directories, its resource limits.
 */
export interface INativeGuestSpec {
  /** Stable per guest; names its runtime directories. */
  id: string;
  /** Absolute path of the program. */
  executable: string;
  /** Its arguments. `{socketDir}` becomes the guest's socket directory, `{hostDir}` the directory its `files` are copied into. */
  args: string[];
  /**
   * Files the guest reads, copied into `{hostDir}` before it starts: a directory only this guest's group can enter,
   * so another guest cannot read them. Never a path in a place every user can reach (`/tmp`): a guest that can guess a
   * path reads any world-readable file there, another site's program with it.
   */
  files?: IGuestFile[];
  cwd: string;
  identity: IGuestIdentity | null;
  writableDirs: string[];
  label?: ISpawnerGuestLabel;
  resourceLimits?: IGuestResourceLimits;
}
