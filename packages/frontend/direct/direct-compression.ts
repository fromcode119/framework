import { gzipSync } from 'node:zlib';

/** Gzip for the plain answers that are not already encoded, as Next's own compression does. */
export class DirectCompression {
  private static readonly THRESHOLD = 1024;
  private static readonly COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml|manifest\+json|xhtml\+xml)|image\/svg\+xml)/i;

  static apply(body: Buffer, headers: Headers, acceptEncoding: string, method: string): Buffer {
    if (method === 'HEAD' || headers.has('content-encoding') || headers.has('content-range')) return body;
    if (!DirectCompression.COMPRESSIBLE.test(String(headers.get('content-type') || ''))) return body;
    if (body.length < DirectCompression.THRESHOLD) return body;
    const cacheControl = String(headers.get('cache-control') || '');
    if (/no-transform/i.test(cacheControl)) return body;
    headers.append('vary', 'Accept-Encoding');
    if (!/\bgzip\b/i.test(acceptEncoding)) return body;
    const packed = gzipSync(body);
    headers.set('content-encoding', 'gzip');
    headers.set('content-length', String(packed.length));
    return packed;
  }
}
