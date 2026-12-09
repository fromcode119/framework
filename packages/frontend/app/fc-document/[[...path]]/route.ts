import { NextRequest } from 'next/server';
import { StorefrontDocumentRenderer } from '@/lib/document/storefront-document-renderer';
import { StorefrontDocumentRequest } from '@/lib/document/storefront-document-request';
import { StorefrontDocumentCache } from '@/lib/document/storefront-document-cache';
import { DocumentCompression } from '@/lib/document/document-compression';
import { FrontendConfigCache } from '@/lib/frontend-config-cache';
import { CookieConstants } from '@fromcode119/core/client';
import { DocumentResponseHeaders } from '@/lib/document/document-response-headers';
import { RequestScope } from '@/lib/request-scope';
import { NextDocumentSignals } from '@/lib/next-document-signals';

/**
 * The islands document route. Not addressed by visitors: the proxy rewrites `/` and every content
 * path here (see `FrontendProxyRoute`), and `fc-document` is
 * a reserved root segment, so a direct request for `/fc-document/...` from outside never resolves as
 * content either — it serves the same document the rewrite would, which is harmless.
 *
 * Every answer, cached or fresh, leaves with the security headers the site's own settings ask for
 * (DocumentResponseHeaders): they are added on the way out, so a cached page never keeps headers the
 * site has since changed.
 */
export class StorefrontDocumentRoute {
  static async GET(request: NextRequest, context: { params: Promise<{ path?: string[] }> }): Promise<Response> {
    // One memo for the whole request (RequestScope): the render's many readers of the same site
    // payload share one fetch instead of each making its own round trip to the api.
    // A request with nothing personal on it may also share the site-wide payloads kept across requests
    // at the site's current revision (SiteRevisionMemo) — with or without a query string.
    const anonymous = StorefrontDocumentCache.impersonal(request.method, request.cookies.getAll().map((cookie) => cookie.name));
    const shareKey = anonymous ? StorefrontDocumentRequest.originOf(request.headers, request.nextUrl).toLowerCase() : '';
    return RequestScope.run(async () => {
      const host = String(request.headers.get('x-forwarded-host') || request.headers.get('host') || '');
      const response = await NextDocumentSignals.translate(() => StorefrontDocumentRoute.document(request, context));
      return DocumentResponseHeaders.apply(response, await DocumentResponseHeaders.forSite(host));
    }, { shareKey });
  }

  /** The same resolution, answered as data: the document's plan (`IDocumentPlan`) and the theme render's inputs, or the redirect, 404 or holding page the document would have been. Never cached. */
  static async PLAN(request: NextRequest, context: { params: Promise<{ path?: string[] }> }): Promise<Response> {
    return RequestScope.run(async () => {
      const host = String(request.headers.get('x-forwarded-host') || request.headers.get('host') || '');
      const response = await NextDocumentSignals.translate(() => StorefrontDocumentRoute.document(request, context, true));
      return DocumentResponseHeaders.apply(response, await DocumentResponseHeaders.forSite(host));
    }, { shareKey: '' });
  }

  /**
   * Only what a cache hit takes: the key the document would be cached under (null when this request may not be served
   * from the cache) and the site's security headers. The native front keeps the documents it drew under these keys.
   */
  static async CACHE_KEY(request: NextRequest, context: { params: Promise<{ path?: string[] }> }): Promise<Response> {
    return RequestScope.run(async () => {
      const host = String(request.headers.get('x-forwarded-host') || request.headers.get('host') || '');
      const params = await context.params;
      const origin = StorefrontDocumentRequest.originOf(request.headers, request.nextUrl);
      const documentRequest = StorefrontDocumentRequest.from(params?.path, request.nextUrl, request.headers.get('accept-encoding') || '', origin, true);
      const key = await StorefrontDocumentRoute.keyFor(request, documentRequest, origin);
      const response = new Response(JSON.stringify({ cacheKey: key }), { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Fc-Document-Plan': 'key' } });
      return DocumentResponseHeaders.apply(response, await DocumentResponseHeaders.forSite(host));
    }, { shareKey: '' });
  }

  /** The key this request's document is cached under, or null when it must not be served from the cache. */
  private static async keyFor(request: NextRequest, documentRequest: StorefrontDocumentRequest, origin: string): Promise<string | null> {
    if (!StorefrontDocumentCache.cacheable(request.method, request.cookies.getAll().map((cookie) => cookie.name), request.nextUrl.searchParams)) return null;
    // The same `/system/frontend` payload the render reads (request-scoped cache), so a miss fetches it once.
    return StorefrontDocumentCache.key({
      origin,
      pathname: documentRequest.pathname,
      searchParams: request.nextUrl.searchParams,
      locale: String(request.cookies.get(CookieConstants.LOCALE)?.value || ''),
      encoding: DocumentCompression.negotiate(documentRequest.acceptEncoding),
      frontend: await FrontendConfigCache.read(),
    });
  }

  private static async document(request: NextRequest, context: { params: Promise<{ path?: string[] }> }, planOnly = false): Promise<Response> {
    const params = await context.params;
    const origin = StorefrontDocumentRequest.originOf(request.headers, request.nextUrl);
    const documentRequest = StorefrontDocumentRequest.from(params?.path, request.nextUrl, request.headers.get('accept-encoding') || '', origin, planOnly);
    const render = () => StorefrontDocumentRenderer.render(documentRequest);
    if (planOnly) return render();
    const key = await StorefrontDocumentRoute.keyFor(request, documentRequest, origin);
    if (!key) return StorefrontDocumentCache.bypass(await render());
    return StorefrontDocumentCache.read(key) ?? StorefrontDocumentCache.write(key, await render());
  }
}
