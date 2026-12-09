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
