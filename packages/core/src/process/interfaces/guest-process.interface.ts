import type { IMessagePort } from '@core/process/interfaces/message-port.interface';
import type { IGuestProcessHandle } from '@core/process/interfaces/guest-process-handle.interface';

/** A running Node guest with its channel to the host. */
export interface IGuestProcess extends IGuestProcessHandle {
  /** The channel to the guest: IPC for a forked child, a framed Unix socket for a spawned one. */
  readonly port: IMessagePort;
}
