import { SpawnerClient } from '@core/process/spawner-client';
import { SpawnedGuestHandle } from '@core/process/spawned-guest-handle';
import { IGuestProcess } from '@core/process/interfaces/guest-process.interface';
import { IMessagePort } from '@core/process/interfaces/message-port.interface';

/** A Node guest the privileged spawner started as another user; the channel is the socket it connected back on. */
export class SpawnedGuestProcess extends SpawnedGuestHandle implements IGuestProcess {
  constructor(spawner: SpawnerClient, id: string, pid: number, readonly port: IMessagePort, socketDir: string) {
    super(spawner, id, pid, socketDir);
  }
}
