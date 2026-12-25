import http, { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { DirectCompression } from '@/direct/direct-compression';
import { FrontendLayoutStylesheets } from '@/lib/document/frontend-layout-stylesheets';
import { DirectDocumentAssets } from '@/direct/direct-document-assets';
import { DirectRouter } from '@/direct/direct-router';
import { DirectStaticFiles } from '@/direct/direct-static-files';
import { NextRequest } from '@/direct/shims/next-request';
import { IDirectListenOptions } from '@/direct/interfaces/direct-listen-options.interface';

/**
 * The storefront's HTTP server without Next: a plain Node server that gives each request to
 * `DirectRouter`. Started by the app launcher in place of `next start` when the deployment asks for it.
 */
export class DirectFrontend {
  /**
   * `planSocket` is the internal listener the native front asks for plans on (`x-fc-document-plan`). It is a unix
   * socket in a directory only this user can enter, and it is the only listener that answers a plan: on the public
   * one the header means nothing, because a plan carries server-internal data.
   */
  static async start(options: IDirectListenOptions, appDirectory: string, planSocket?: string): Promise<http.Server> {
    const files = new DirectStaticFiles(appDirectory);
    if (planSocket) await DirectFrontend.listen(new DirectRouter(files, true), (server) => server.listen(planSocket));
    return DirectFrontend.listen(new DirectRouter(files), (server) => server.listen(options.port, options.hostname));
  }

  /**
   * Writes this build's document assets (`DirectDocumentAssets`) for the native front. Run once at build time from
   * the storefront directory, after the storefront and its runtime are built: `npm run build:frontend-assets`.
   */
  static writeDocumentAssets(frontendDirectory: string): string {
    FrontendLayoutStylesheets.publish();
    return DirectDocumentAssets.write(frontendDirectory);
  }

  private static listen(router: DirectRouter, bind: (server: http.Server) => void): Promise<http.Server> {
    const server = http.createServer((incoming, outgoing) => {
      DirectFrontend.serve(router, incoming, outgoing).catch((error) => {
        console.error('[direct-frontend] could not answer', error);
        if (!outgoing.headersSent) outgoing.writeHead(500);
        outgoing.end();
      });
    });
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.once('listening', () => {
        server.off('error', reject);
        resolve(server);
      });
      bind(server);
    });
  }

  private static async serve(router: DirectRouter, incoming: IncomingMessage, outgoing: ServerResponse): Promise<void> {
    const response = await router.handle(DirectFrontend.requestOf(incoming));
    const headers = new Headers(response.headers);
    const body = Buffer.from(await response.arrayBuffer());
    const sent = DirectCompression.apply(body, headers, String(incoming.headers['accept-encoding'] || ''), String(incoming.method));
    if (!headers.has('content-length') && response.status !== 204 && response.status !== 304) headers.set('content-length', String(sent.length));
    const lines: Array<[string, string | string[]]> = [];
    for (const [name, value] of headers) if (name !== 'set-cookie') lines.push([name, value]);
    const cookies = headers.getSetCookie();
    if (cookies.length) lines.push(['set-cookie', cookies]);
    outgoing.writeHead(response.status, response.statusText || undefined, Object.fromEntries(lines));
    outgoing.end(incoming.method === 'HEAD' ? undefined : sent);
  }

  private static requestOf(incoming: IncomingMessage): NextRequest {
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (value === undefined) continue;
      if (Array.isArray(value)) value.forEach((item) => headers.append(name, item));
      else headers.set(name, value);
    }
    const method = String(incoming.method || 'GET').toUpperCase();
    const init: RequestInit & { duplex?: string } = { method, headers };
    if (method !== 'GET' && method !== 'HEAD') {
      init.body = Readable.toWeb(incoming) as ReadableStream;
      init.duplex = 'half';
    }
    return new NextRequest(`http://${incoming.headers.host || 'localhost'}${incoming.url || '/'}`, init);
  }
}
