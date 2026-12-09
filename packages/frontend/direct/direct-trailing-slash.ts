import querystring from 'node:querystring';
import { NextRequest } from '@/direct/shims/next-request';

/**
 * Next sends `/shop/` to `/shop` with a 308 before any route or proxy runs, and the storefront never configures
 * otherwise, so a request that reaches this server with a trailing slash gets the same answer. The target is written
 * the way Next writes it, so it is never an address on another site: the path is the URL parser's (a backslash is a
 * slash, dot segments are resolved) with runs of slashes made one, so `//evil.example/` goes to `/evil.example`, and the
 * query is parsed and written again by Node's `querystring`. The body is the target and `refresh` repeats it.
 */
export class DirectTrailingSlash {
  static redirect(request: NextRequest): Response | null {
    const pathname = request.nextUrl.pathname.replace(/\/{2,}/g, '/');
    if (pathname.length < 2 || !pathname.endsWith('/')) return null;
    const query = querystring.stringify(querystring.parse(request.nextUrl.search.replace(/^\?/, '')));
    const target = `${pathname.replace(/\/+$/, '')}${query ? `?${query}` : ''}`;
    return new Response(new TextEncoder().encode(target), { status: 308, headers: { location: target, refresh: `0;url=${target}` } });
  }
}
