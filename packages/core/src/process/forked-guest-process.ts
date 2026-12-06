import type { ChildProcess } from 'child_process';
import { IpcMessagePort } from '@core/process/ipc-message-port';
import { ForkedGuestHandle } from '@core/process/forked-guest-handle';
import type { IGuestProcess } from '@core/process/interfaces/guest-process.interface';
import type { IMessagePort } from '@core/process/interfaces/message-port.interface';

/** A Node guest that is our own forked child, with its IPC channel. */
export class ForkedGuestProcess extends ForkedGuestHandle implements IGuestProcess {
  readonly port: IMessagePort;

  constructor(child: ChildProcess, socketDir: string, stoppedFor: () => string | null = () => null) {
    super(child, socketDir, stoppedFor);
    this.port = new IpcMessagePort(child);
  }
}
