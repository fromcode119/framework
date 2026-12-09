import { NextRequest } from '@/direct/shims/next-request';

/**
 * Next sends `/shop/` to `/shop` with a 308 before any route or proxy runs, and the storefront never configures
 * otherwise, so a request that reaches this server with a trailing slash gets the same answer: the body is the
 * target and `refresh` repeats it, as Next writes both. The query string travels with it.
 */
export class DirectTrailingSlash {
  static redirect(request: NextRequest): Response | null {
    const pathname = request.nextUrl.pathname;
    if (pathname.length < 2 || !pathname.endsWith('/')) return null;
    const target = `${pathname.replace(/\/+$/, '')}${request.nextUrl.search}`;
    return new Response(new TextEncoder().encode(target), { status: 308, headers: { location: target, refresh: `0;url=${target}` } });
  }
}
