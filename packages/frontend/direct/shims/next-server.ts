import { DirectCookieJar } from '@/direct/direct-cookie-jar';
import { DirectNextUrl } from '@/direct/direct-next-url';

/** A request as Next's middleware and route handlers see it: the web Request plus `nextUrl` and `cookies`. */
export class NextRequest extends Request {
  readonly nextUrl: DirectNextUrl;
  readonly cookies: DirectCookieJar;

  constructor(input: string | URL | Request, init?: RequestInit) {
    super(input as RequestInfo, init);
    this.nextUrl = new DirectNextUrl(typeof input === 'string' || input instanceof URL ? String(input) : input.url);
    this.cookies = new DirectCookieJar(this.headers.get('cookie') || '');
  }
}

/**
 * The response a proxy returns. `next()` and `rewrite()` are instructions to the router rather than
 * answers; whatever headers they carry are added to the answer that follows.
 */
export class NextResponse extends Response {
  /** What the router should do with this answer: send it, carry on to the route, or route elsewhere. */
  action: string = 'respond';
  rewriteTarget: URL | null = null;

  static next(): NextResponse {
    const response = new NextResponse(null, { status: 200 });
    response.action = 'next';
    return response;
  }

  static rewrite(target: string | URL): NextResponse {
    const response = new NextResponse(null, { status: 200 });
    response.action = 'rewrite';
    response.rewriteTarget = new URL(String(target));
    return response;
  }

  static redirect(target: string | URL, init?: number | ResponseInit): NextResponse {
    const options: ResponseInit = typeof init === 'number' ? { status: init } : { ...(init || {}) };
    const headers = new Headers(options.headers);
    headers.set('location', String(target));
    return new NextResponse(null, { ...options, status: options.status ?? 307, headers });
  }
}

/** Next's `connection()` marks a page dynamic. Every request here is served fresh, so there is nothing to mark. */
export const connection = (): Promise<void> => Promise.resolve();
