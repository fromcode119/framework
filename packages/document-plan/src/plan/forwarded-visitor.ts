import { IProxyRequest } from '../interfaces/proxy-request.interface';
import { IRequestContext } from '../interfaces/request-context.interface';

/**
 * The visitor's request as another server forwards it: the path and query the visitor asked for and the headers
 * that decide the site and the visitor. Read the way the storefront reads its own request: the url is the path on
 * `http://<host>` (`localhost` without one), a cookie is the first of its name with its value percent-decoded when
 * that decodes, and a header name is case-insensitive.
 */
export class ForwardedVisitor {
  readonly url: URL;
  private readonly headerValues: Map<string, string>;
  private readonly cookies: Array<{ name: string; value: string }>;

  private constructor(path: string, headers: Record<string, string>, private readonly visitorAddress: string) {
    this.headerValues = new Map(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), String(value)]));
    this.url = new URL(`http://${this.header('host') || 'localhost'}${path}`);
    this.cookies = ForwardedVisitor.parseCookies(this.header('cookie'));
  }

  /**
   * Null when `path` is not a path (`/…`) or the host makes no address. A path that starts with `//` is still a path
   * on the forwarded host (`//shop` is `/shop`'s document, as the storefront reads it): it is written after the host,
   * so it can never name another one. `address` is the visitor's network address as the caller resolved it, never
   * read from the forwarded headers here.
   */
  static of(path: unknown, headers: unknown, address = ''): ForwardedVisitor | null {
    if (typeof path !== 'string' || !path.startsWith('/')) return null;
    const source = headers && typeof headers === 'object' && !Array.isArray(headers) ? (headers as Record<string, unknown>) : {};
    const text: Record<string, string> = {};
    for (const [name, value] of Object.entries(source)) if (typeof value === 'string') text[name] = value;
    try {
      return new ForwardedVisitor(path, text, address);
    } catch {
      return null;
    }
  }

  /** One header's value; '' when it was not forwarded. */
  header(name: string): string {
    return this.headerValues.get(name.toLowerCase()) ?? '';
  }

  /** The forwarded headers as a `Headers`. */
  headers(): Headers {
    const headers = new Headers();
    for (const [name, value] of this.headerValues) headers.set(name, value);
    return headers;
  }

  cookie(name: string): string | null {
    return this.cookies.find((cookie) => cookie.name === name)?.value ?? null;
  }

  /** The names of the cookies the visitor sent, in order. */
  cookieNames(): string[] {
    return this.cookies.map((cookie) => cookie.name);
  }

  /** The request as the storefront's proxy rules read it: a page view, GET. */
  proxyRequest(): IProxyRequest {
    return { method: 'GET', pathname: this.url.pathname, search: this.url.search, header: (name) => this.header(name), cookie: (name) => this.cookie(name) };
  }

  /** The request as the server api calls read it. */
  context(): IRequestContext {
    return { cookie: async (name) => this.cookie(name) ?? '', header: async (name) => this.header(name), address: () => this.visitorAddress };
  }

  private static parseCookies(header: string): Array<{ name: string; value: string }> {
    const cookies: Array<{ name: string; value: string }> = [];
    for (const part of header.split(';')) {
      const at = part.indexOf('=');
      if (at < 0) continue;
      const name = part.slice(0, at).trim();
      if (name) cookies.push({ name, value: ForwardedVisitor.decode(part.slice(at + 1).trim()) });
    }
    return cookies;
  }

  private static decode(value: string): string {
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
}
