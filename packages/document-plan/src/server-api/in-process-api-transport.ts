import http, { IncomingMessage, RequestListener } from 'node:http';
import { duplexPair } from 'node:stream';
import { ApiVersionUtils } from '@fromcode119/core/client';
import { IApiTransport } from '../interfaces/api-transport.interface';
import { IInProcessCaller } from '../interfaces/in-process-caller.interface';

/**
 * The api inside the same process: each call is handed to the api's own request listener over an in-memory
 * stream pair, so it passes through exactly the middleware an HTTP call does (host resolution, auth, rate
 * limits, error handling) without a socket, a port or a second process. It satisfies the same contract as
 * `HttpApiTransport`, so the render cannot tell the two apart.
 */
export class InProcessApiTransport implements IApiTransport {
  /** The address calls are made against. It names no real host: it only fills the url a render builds. */
  static readonly BASE = 'http://api.in-process';

  /**
   * The mark every call carries on its socket: that it was made in this process, and for which visitor address. A
   * symbol on the socket object, which nothing that arrives over the network can set — a header, a body or a url is
   * text, and a real socket is created by node, never by the client — so the api may trust what it says.
   */
  private static readonly CALLER = Symbol('in-process api caller');

  private readonly server: http.Server;

  /** `visitorAddress` names, at the moment of each call, the visitor the call is made for ('' when unknown). */
  constructor(listener: RequestListener, private readonly visitorAddress: () => string = () => '') {
    this.server = http.createServer(listener);
  }

  /** The mark of a request made through this transport, or null for any other request (one that came over the network). */
  static callerOf(request: { socket?: unknown } | null | undefined): IInProcessCaller | null {
    const socket = request?.socket as Record<symbol, unknown> | null | undefined;
    const caller = socket ? socket[InProcessApiTransport.CALLER] : undefined;
    return caller && typeof caller === 'object' ? (caller as IInProcessCaller) : null;
  }

  prefixes(): string[] {
    return [`${InProcessApiTransport.BASE}${ApiVersionUtils.prefix()}`];
  }

  internalBase(): string {
    return InProcessApiTransport.BASE;
  }

  async fetch(url: string, init: RequestInit): Promise<Response> {
    const target = new URL(url);
    const body = init.body === undefined || init.body === null ? null : Buffer.from(await new Response(init.body).arrayBuffer());
    const headers = Object.fromEntries(new Headers(init.headers).entries());
    headers.host = target.host;
    headers.connection = 'close';
    if (body) headers['content-length'] = String(body.length);
    const [client, server] = duplexPair();
    const caller: IInProcessCaller = { visitorAddress: this.visitorAddress() };
    Object.defineProperty(server, InProcessApiTransport.CALLER, { value: Object.freeze(caller) });
    this.server.emit('connection', server);
    return new Promise<Response>((resolve, reject) => {
      const request = http.request({ method: init.method || 'GET', path: `${target.pathname}${target.search}`, headers, createConnection: () => client });
      const abort = () => request.destroy(init.signal?.reason instanceof Error ? init.signal.reason : new Error('aborted'));
      if (init.signal?.aborted) abort();
      init.signal?.addEventListener('abort', abort, { once: true });
      request.on('error', (error) => { init.signal?.removeEventListener('abort', abort); server.destroy(); reject(error); });
      request.on('response', (response) => InProcessApiTransport.collect(response).then((answer) => {
        init.signal?.removeEventListener('abort', abort);
        server.destroy();
        resolve(answer);
      }, reject));
      request.end(body ?? undefined);
    });
  }

  private static async collect(response: IncomingMessage): Promise<Response> {
    const chunks: Buffer[] = [];
    for await (const chunk of response) chunks.push(chunk as Buffer);
    const headers = new Headers();
    for (let index = 0; index < response.rawHeaders.length; index += 2) headers.append(response.rawHeaders[index], response.rawHeaders[index + 1]);
    const status = response.statusCode || 500;
    const empty = status === 204 || status === 205 || status === 304;
    return new Response(empty ? null : Buffer.concat(chunks), { status, statusText: response.statusMessage, headers });
  }
}
