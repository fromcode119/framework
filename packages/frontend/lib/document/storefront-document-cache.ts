import { IStoredDocument } from '@/lib/interfaces/stored-document.interface';

/**
 * Rendered storefront documents, kept for anonymous visitors.
 *
 * Rendering a page costs about half a second of server time, every time, and every anonymous visitor
 * of a URL gets byte-for-byte the same document. The cache hands that document back while nothing it
 * was built from has changed.
 *
 * WHAT MAKES AN ENTRY STALE — nothing time-based. The key carries:
 *  - the site's content revision (`/system/frontend` → `contentRevision`), which the api bumps on every
 *    write that can reach a page: an order, a booking, a saved collection, a setting;
 *  - a fingerprint of that whole payload, so a theme or plugin update, a visibility change or a
 *    public setting starts new keys by itself;
 *  - the origin (scheme AND host), the path, the query, the locale cookie and the response encoding.
 *    The document embeds absolute asset URLs built from the origin, so the deploy warm-up's plain-http
 *    render of a host must never be the entry an https visitor is served — its `http://` image URLs
 *    were the LCP image on https pages.
 *
 * WHO IS NEVER SERVED FROM IT: anyone holding a session or preview cookie, any request with a query
 * beyond the locale parameters and what an advertisement adds to a link (editor sessions, previews and plugin-specific links arrive that way),
 * and any response that is not a plain 200 or 404 document — redirects, holding pages and errors are
 * rendered every time. What a visitor does after the page loads (a cart, a checkout, a booking
 * calendar, a login) happens in the browser against the api and never passes through here.
 *
 * Bounded by size, least-recently-used first out: a busy catalogue cannot grow it without limit.
 * The bound is small on purpose. The documents are Buffers, which live in malloc'd memory outside V8's heap,
 * so they count against the container but not against any heap setting: at 32 MB this cache alone held
 * 34 MB of ArrayBuffers in the storefront's main process (measured on production, 2026-12-04), next to the
 * 24 MB of SiteRevisionMemo, inside a 512 MB container that also carries every theme's render process.
 */
export class StorefrontDocumentCache {
  /** Response header saying what happened, so a measurement can tell a hit from a render. */
  static readonly STATUS_HEADER = 'X-Fc-Document-Cache';

  private static readonly MAX_BYTES = 12 * 1024 * 1024;

  private static readonly entries = new Map<string, IStoredDocument>();

  private static bytes = 0;

  static read(key: string): Response | null {
    const stored = StorefrontDocumentCache.entries.get(key);
    if (!stored) return null;
    // Re-inserted so the map's order stays least-recently-used first.
    StorefrontDocumentCache.entries.delete(key);
    StorefrontDocumentCache.entries.set(key, stored);
    const headers = new Headers(stored.headers);
    headers.set(StorefrontDocumentCache.STATUS_HEADER, 'hit');
    return new Response(stored.body.slice(), { status: stored.status, headers });
  }

  /** Stores `response` if it is a document worth keeping, and hands back a response to send. */
  static async write(key: string, response: Response): Promise<Response> {
    const status = response.status;
    const headers = new Headers(response.headers);
    if ((status !== 200 && status !== 404) || headers.has('set-cookie') || !String(headers.get('content-type') || '').startsWith('text/html')) {
      headers.set(StorefrontDocumentCache.STATUS_HEADER, 'bypass');
      return new Response(response.body, { status, headers });
    }
    const body = new Uint8Array(await response.arrayBuffer());
    StorefrontDocumentCache.store(key, { body, status, headers: [...headers.entries()] });
    headers.set(StorefrontDocumentCache.STATUS_HEADER, 'miss');
    return new Response(body.slice(), { status, headers });
  }

  /** A response that was not eligible at all, labelled so. */
  static bypass(response: Response): Response {
    const headers = new Headers(response.headers);
    headers.set(StorefrontDocumentCache.STATUS_HEADER, 'bypass');
    return new Response(response.body, { status: response.status, headers });
  }

  private static store(key: string, entry: IStoredDocument): void {
    if (entry.body.byteLength > StorefrontDocumentCache.MAX_BYTES / 8) return;
    const previous = StorefrontDocumentCache.entries.get(key);
    if (previous) StorefrontDocumentCache.bytes -= previous.body.byteLength;
    StorefrontDocumentCache.entries.delete(key);
    StorefrontDocumentCache.entries.set(key, entry);
    StorefrontDocumentCache.bytes += entry.body.byteLength;
    for (const [oldest, stored] of StorefrontDocumentCache.entries) {
      if (StorefrontDocumentCache.bytes <= StorefrontDocumentCache.MAX_BYTES) break;
      StorefrontDocumentCache.entries.delete(oldest);
      StorefrontDocumentCache.bytes -= stored.body.byteLength;
    }
  }

  /** Test seam. */
  static reset(): void {
    StorefrontDocumentCache.entries.clear();
    StorefrontDocumentCache.bytes = 0;
  }
}
