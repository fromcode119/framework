/**
 * What the document renderer needs from an incoming request: the path segments after the `/fc-document`
 * rewrite prefix, the path the visitor actually typed (for `?next=` on the account gate), and the query
 * in the same shape the App Router hands pages (`searchParams`).
 */
export class StorefrontDocumentRequest {
  private constructor(
    readonly segments: string[],
    readonly pathname: string,
    readonly searchParams: Record<string, string | string[] | undefined>,
    readonly acceptEncoding: string,
    /** The origin the visitor requested — what `window.location.origin` will say in the browser. */
    readonly origin: string,
    /** The query string as the visitor sent it (`?a=1`, or empty) — what `window.location.search` will say. */
    readonly search: string = '',
    /** True when the caller wants the resolved plan as data (`IDocumentPlan`), not the finished document. */
    readonly planOnly: boolean = false,
  ) {}

  /** The public origin behind the proxy: forwarded host and scheme first, the request URL's otherwise. */
  static originOf(headers: Headers, url: URL): string {
    const host = String(headers.get('x-forwarded-host') || headers.get('host') || '').split(',')[0].trim();
    if (!host) return '';
    const scheme = String(headers.get('x-forwarded-proto') || '').split(',')[0].trim() || url.protocol.replace(/:$/, '');
    return `${scheme}://${host}`;
  }

  static from(segments: string[] | undefined, url: URL, acceptEncoding = '', origin = '', planOnly = false): StorefrontDocumentRequest {
    const clean = (segments || []).map((part) => String(part || '').trim()).filter(Boolean);
    const searchParams: Record<string, string | string[]> = {};
    for (const key of new Set(url.searchParams.keys())) {
      const values = url.searchParams.getAll(key);
      searchParams[key] = values.length > 1 ? values : values[0];
    }
    return new StorefrontDocumentRequest(clean, `/${clean.join('/')}`, searchParams, String(acceptEncoding || ''), origin, url.search, planOnly);
  }
}
