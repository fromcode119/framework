import { WebSocket } from 'ws';

/**
 * One connection to a browser over the Chrome DevTools Protocol — the protocol every Chromium speaks, so no
 * browser package is needed to use one that runs elsewhere. Closing it, or losing it, fails whatever is waiting.
 */
export class DevtoolsConnection {
  /** A printed document comes back as one message; pictures make it large. */
  private static readonly MAX_MESSAGE_BYTES = 256 * 1024 * 1024;

  private readonly waiting = new Map<number, { resolve(value: any): void; reject(error: Error): void }>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  private readonly listeners = new Map<string, (params: any) => void>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  private last = 0;
  private lose!: (error: Error) => void;
  /** Rejects when the connection is gone: for whoever waits for an event, not for an answer. */
  readonly closed = new Promise<never>((_, reject) => { this.lose = reject; });

  private constructor(private readonly socket: WebSocket) {
    this.closed.catch(() => undefined);
    socket.on('message', (data) => this.receive(String(data)));
    socket.on('error', (error) => this.fail(error));
    socket.on('close', () => this.fail(new Error('The document browser closed the connection')));
  }

  static open(address: string, timeoutMs: number): Promise<DevtoolsConnection> {
    return new Promise((resolve, reject) => {
      const socket = new WebSocket(address, { handshakeTimeout: timeoutMs, maxPayload: DevtoolsConnection.MAX_MESSAGE_BYTES });
      socket.once('error', (error) => reject(new Error(`The document browser cannot be reached: ${error.message}`)));
      socket.once('open', () => resolve(new DevtoolsConnection(socket)));
    });
  }

  send<T = any>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const id = ++this.last;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }), (error) => {
        if (error && this.waiting.delete(id)) reject(error);
      });
    });
  }

  on(event: string, listener: (params: any) => void): void { // eslint-disable-line @typescript-eslint/no-explicit-any
    this.listeners.set(event, listener);
  }

  close(reason?: Error): void {
    if (reason) this.fail(reason);
    this.socket.terminate();
  }

  private receive(data: string): void {
    const message = JSON.parse(data);
    if (message.method) {
      this.listeners.get(message.method)?.(message.params);
      return;
    }
    const waiting = this.waiting.get(message.id);
    if (!waiting) return;
    this.waiting.delete(message.id);
    if (message.error) waiting.reject(new Error(`The document browser refused: ${message.error.message}`));
    else waiting.resolve(message.result);
  }

  private fail(error: Error): void {
    this.lose(error);
    for (const waiting of this.waiting.values()) waiting.reject(error);
    this.waiting.clear();
  }
}
