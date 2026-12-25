import { PublicNetworkFetch } from '@core/security/public-network-fetch';
import { DevtoolsConnection } from '@core/documents/devtools-connection';

/**
 * Answers every request the document makes. The browser runs inside the platform's network and the document was
 * written by an extension, so the browser itself reaches nothing: the page comes from here, a file from a host
 * the operator listed is fetched by the api (public addresses only), and anything else is refused.
 */
export class DocumentResources {
  /** Reserved name (RFC 2606): it can never resolve, so nothing but this class can answer for it. */
  static readonly PAGE = 'http://document.invalid/';
  /** Also for what no request handler sees: a socket, a worker, a frame, another window. */
  private static readonly POLICY = "default-src 'none'; style-src 'unsafe-inline' https:; font-src data: https:; img-src data: https:; form-action 'none'; sandbox";
  private static readonly LARGEST = 20 * 1024 * 1024;
  private static readonly PASSED = ['content-type', 'access-control-allow-origin'];

  constructor(private readonly html: string, private readonly hosts: ReadonlySet<string>, private readonly signal: AbortSignal) {}

  async answer(connection: DevtoolsConnection, sessionId: string, paused: { requestId: string; request: { url: string; method: string; headers: Record<string, string> } }): Promise<void> {
    const { requestId, request } = paused;
    const reply = await this.reply(request).catch(() => null);
    if (!reply) {
      await connection.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, sessionId);
      return;
    }
    await connection.send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: reply.headers, body: reply.body.toString('base64') }, sessionId);
  }

  private async reply(request: { url: string; method: string; headers: Record<string, string> }): Promise<{ headers: Array<{ name: string; value: string }>; body: Buffer } | null> {
    if (request.url === DocumentResources.PAGE) {
      return {
        headers: [{ name: 'content-type', value: 'text/html; charset=utf-8' }, { name: 'content-security-policy', value: DocumentResources.POLICY }],
        body: Buffer.from(this.html, 'utf8'),
      };
    }
    if (request.method !== 'GET' || !request.url.startsWith('https://') || !this.permits(new URL(request.url).hostname)) return null;
    // The browser's own name: a font service answers it with the format that browser reads.
    const headers = { 'user-agent': String(request.headers['User-Agent'] ?? '') };
    const response = await PublicNetworkFetch.fetch(request.url, { headers, signal: this.signal }, (host) => this.permits(host));
    if (!response.ok) return null;
    return {
      headers: DocumentResources.PASSED.flatMap((name) => (response.headers.get(name) ? [{ name, value: String(response.headers.get(name)) }] : [])),
      body: await this.read(response),
    };
  }

  /** Stops at the limit instead of trusting the length the other side states. */
  private async read(response: Response): Promise<Buffer> {
    const parts: Uint8Array[] = [];
    let size = 0;
    const reader = response.body?.getReader();
    for (let part = await reader?.read(); part?.value; part = await reader?.read()) {
      size += part.value.byteLength;
      if (size > DocumentResources.LARGEST) {
        await reader?.cancel();
        throw new Error('A file of the document is too large');
      }
      parts.push(part.value);
    }
    return Buffer.concat(parts);
  }

  private permits(host: string): boolean {
    return this.hosts.has(host.toLowerCase());
  }
}
