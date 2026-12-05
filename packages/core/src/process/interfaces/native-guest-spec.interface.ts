import type { IGuestIdentity } from '@core/process/interfaces/guest-identity.interface';
import type { IGuestResourceLimits } from '@core/process/interfaces/guest-resource-limits.interface';
import type { ISpawnerGuestLabel } from '@core/process/interfaces/spawner-guest-label.interface';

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
  /** Its arguments. `{socketDir}` in any of them becomes the guest's socket directory. */
  args: string[];
  cwd: string;
  identity: IGuestIdentity | null;
  writableDirs: string[];
  label?: ISpawnerGuestLabel;
  resourceLimits?: IGuestResourceLimits;
}
