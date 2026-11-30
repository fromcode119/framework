import { afterEach, describe, expect, it } from 'vitest';
import net from 'net';
import { Duplex } from 'stream';
import { PlatformEdge } from '@cli/services/edge/platform-edge';
import type { IEdgeOrigin } from '@cli/services/edge/interfaces/edge-origin.interface';

/** A server that hands over its whole answer at once and closes, while the visitor has not read it yet. */
class ClosingServerFixture {
  static origin(body: Buffer): IEdgeOrigin {
    const connect = async (): Promise<Duplex> => {
      const upstream = new Duplex({ read() {}, write(_chunk, _encoding, callback) { callback(); } });
      upstream.push(body);
      upstream.push(null);
      upstream.once('end', () => upstream.destroy());
      return upstream;
    };
    return { config: { proxyProtocol: false, hosts: [], isDefault: true }, start: async () => {}, stop: () => {}, ready: true, connect } as unknown as IEdgeOrigin;
  }
}

describe('PlatformEdge with a slow visitor', () => {
  const stops: Array<() => Promise<void>> = [];
  afterEach(async () => { for (const stop of stops.splice(0)) await stop(); });

  it('delivers everything the server sent before it closes the connection', async () => {
    // Far more than the operating system takes at once, so most of it is still queued when the server closes.
    const body = Buffer.alloc(16 * 1024 * 1024, 'a');
    const edge = new PlatformEdge([{ port: 0, protocol: 'http', acceptProxyFrom: [], legacy: true }], [ClosingServerFixture.origin(body)]);
    const [port] = await edge.start();
    stops.push(() => edge.stop(0));

    const received = await new Promise<number>((resolve, reject) => {
      let bytes = 0;
      const socket = net.connect({ host: '127.0.0.1', port }, () => {
        socket.pause();
        setTimeout(() => socket.resume(), 200);
      });
      socket.on('data', (chunk) => { bytes += chunk.length; });
      socket.on('close', () => resolve(bytes));
      socket.on('error', reject);
    });

    expect(received).toBe(body.length);
  }, 30_000);
});
