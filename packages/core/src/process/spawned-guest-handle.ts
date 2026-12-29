import path from 'path';
import { SpawnerClient } from '@core/process/spawner-client';
import { IGuestProcessHandle } from '@core/process/interfaces/guest-process-handle.interface';
import { GuestOutputStream } from '@core/process/enums/guest-output-stream.enum';

/**
 * A guest the privileged spawner started as another user: not our child, so exit and output arrive
 * as notifications from the spawner and `kill` is a request to it.
 */
export class SpawnedGuestHandle implements IGuestProcessHandle {
  readonly socketMode = 0o666;

  constructor(
    private readonly spawner: SpawnerClient,
    private readonly id: string,
    readonly pid: number,
    readonly socketDir: string,
  ) {}

  /** The `host` directory beside its own (`PrivilegedSpawner.prepare`). */
  get filesDir(): string {
    return path.join(path.dirname(this.socketDir), 'host');
  }

  get launcher(): SpawnerClient {
    return this.spawner;
  }

  kill(signal: NodeJS.Signals = 'SIGKILL'): void {
    this.spawner.kill(this.id, signal);
  }

  onExit(listener: (code: number | null, signal: string | null, reason?: string | null) => void): void {
    // Only THIS process's exit: a predecessor with the same id may still be reported after the swap.
    this.spawner.onExit(this.id, (code, signal, pid, reason) => { if (pid === null || pid === this.pid) listener(code, signal, reason ?? null); });
  }

  onOutput(listener: (stream: GuestOutputStream, line: string) => void): void {
    this.spawner.onOutput(this.id, listener);
  }
}
