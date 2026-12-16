import http from 'node:http';
import { AddressInfo } from 'node:net';
import { HttpApiTransport } from '../src';
import { ApiTransportContract, IContractCall } from './api-transport-contract';

/** A real HTTP api on a free port, reached through the transport's own prefixes (INTERNAL_API_URL). */
ApiTransportContract.define('HttpApiTransport', async (answer) => {
  const calls: IContractCall[] = [];
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(request.headers)) headers[key] = Array.isArray(value) ? value.join(', ') : String(value);
      const call = { method: String(request.method), path: String(request.url), headers, body: Buffer.concat(chunks).toString('utf8') };
      calls.push(call);
      const result = answer(call);
      setTimeout(() => {
        response.writeHead(result.status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(result.body ?? {}));
      }, result.delayMs ?? 0);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const previous = process.env.INTERNAL_API_URL;
  process.env.INTERNAL_API_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    transport: new HttpApiTransport(),
    calls,
    stop: async () => {
      if (previous === undefined) delete process.env.INTERNAL_API_URL; else process.env.INTERNAL_API_URL = previous;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
});
