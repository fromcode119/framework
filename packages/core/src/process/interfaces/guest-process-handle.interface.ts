import { GuestOutputStream } from '@core/process/enums/guest-output-stream.enum';
import { SpawnerClient } from '@core/process/spawner-client';

/** A running guest, however it was started and whether or not it has a channel back to its host. */
export interface IGuestProcessHandle {
  readonly pid: number | null;
  /**
   * A directory the guest owns and the launching process can reach — where the guest puts a socket of
   * its own (an isolated plugin's route server, a native guest's server). Unreadable by every other guest
   * when identities are in force.
   */
  readonly socketDir: string;
  /** Where the `files` of its spec were put: only this guest can enter it, and it cannot write there when identities are in force. */
  readonly filesDir: string;
  /** `0o600` when guest and host are the same user, `0o666` when they are not (the directory guards it). */
  readonly socketMode: number;
  /** The spawner that started it — which `extension-host` it runs in — or null for the api's own child. */
  readonly launcher: SpawnerClient | null;
  kill(signal?: NodeJS.Signals): void;
  /** `reason` is set when its launcher stopped it on purpose (a resource limit), and says why. */
  onExit(listener: (code: number | null, signal: string | null, reason?: string | null) => void): void;
  onOutput(listener: (stream: GuestOutputStream, line: string) => void): void;
}
