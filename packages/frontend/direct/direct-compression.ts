import { gzipSync } from 'node:zlib';
import { DirectPlanRequest } from '@/direct/direct-plan-request';

/**
 * Gzip for the plain answers that are not already encoded, as Next's own compression does. Next streams an
 * answer to its compression, so the size threshold only holds back an answer that declared its length up front;
 * a short answer with no declared length (the holding page, a route's text) is compressed like any other.
 */
export class DirectCompression {
  private static readonly THRESHOLD = 1024;
  private static readonly COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml|manifest\+json|xhtml\+xml)|image\/svg\+xml)/i;

  static apply(body: Buffer, headers: Headers, acceptEncoding: string, method: string): Buffer {
    if (method === 'HEAD' || headers.has('content-encoding') || headers.has('content-range')) return body;
    // A plan or cache key is data for the native front on the internal socket, which reads it as it is: the encoding it
    // names when asking is the one the DOCUMENT is to be drawn in, not one to wrap the plan in.
    if (headers.has(DirectPlanRequest.HEADER)) return body;
    if (!DirectCompression.COMPRESSIBLE.test(String(headers.get('content-type') || ''))) return body;
    const cacheControl = String(headers.get('cache-control') || '');
    if (/no-transform/i.test(cacheControl)) return body;
    headers.append('vary', 'Accept-Encoding');
    const declared = headers.get('content-length');
    if (declared !== null && Number(declared) < DirectCompression.THRESHOLD) return body;
    if (!/\bgzip\b/i.test(acceptEncoding)) return body;
    const packed = gzipSync(body);
    headers.set('content-encoding', 'gzip');
    headers.set('content-length', String(packed.length));
    return packed;
  }
}
