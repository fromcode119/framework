import type { IGuestProcess } from '@core/process/interfaces/guest-process.interface';
import type { IGuestProcessSpec } from '@core/process/interfaces/guest-process-spec.interface';
import type { IGuestProcessHandle } from '@core/process/interfaces/guest-process-handle.interface';
import type { INativeGuestSpec } from '@core/process/interfaces/native-guest-spec.interface';

/**
 * Starts guest processes — isolated plugins, theme render hosts — for whoever hosts them.
 *
 * Two implementations, chosen per process by `GuestProcessLaunchers.current()`: with a privileged
 * spawner (the app started as root, forked the spawner, and dropped to its own user) guests run as
 * their own unprivileged users; without one they are forked directly and share the app's user. The
 * hosts above do not know which they got beyond `isolatesIdentity`, which the admin reports.
 */
export abstract class GuestProcessLauncher {
  /** True when guests really run as the identity the spec names — a different OS user from the app. */
  abstract readonly isolatesIdentity: boolean;

  abstract launch(spec: IGuestProcessSpec): Promise<IGuestProcess>;

  /** Starts a native program as a guest; it answers on a socket of its own in `socketDir`. */
  abstract launchNative(spec: INativeGuestSpec): Promise<IGuestProcessHandle>;

  /** `{socketDir}` in a native guest's arguments, filled in. */
  static nativeArgsFor(spec: INativeGuestSpec, socketDir: string): string[] {
    return spec.args.map((arg) => arg.split('{socketDir}').join(socketDir));
  }
}
