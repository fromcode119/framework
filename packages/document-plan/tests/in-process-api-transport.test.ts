import { InProcessApiTransport } from '../src';
import { ApiTransportContract, IContractCall } from './api-transport-contract';

/** The api's request listener in this process, reached with no socket. */
ApiTransportContract.define('InProcessApiTransport', async (answer) => {
  const calls: IContractCall[] = [];
  const transport = new InProcessApiTransport((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk) => chunks.push(chunk));
    request.on('end', () => {
      const headers: Record<string, string> = {};
      for (const [key, value] of Object.entries(request.headers)) headers[key] = Array.isArray(value) ? value.join(', ') : String(value);
      const call = { method: String(request.method), path: String(request.url), headers, body: Buffer.concat(chunks).toString('utf8') };
      calls.push(call);
      const result = answer(call);
      setTimeout(() => {
        if (response.destroyed) return;
        response.writeHead(result.status, { 'content-type': 'application/json' });
        response.end(JSON.stringify(result.body ?? {}));
      }, result.delayMs ?? 0);
    });
  });
  return { transport, calls, stop: async () => {} };
});
