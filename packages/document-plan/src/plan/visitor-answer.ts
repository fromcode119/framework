import { IVisitorAnswer } from '../interfaces/visitor-answer.interface';

/** The answers the storefront gives for an address that is no document to draw, as data (`IVisitorAnswer`). */
export class VisitorAnswer {
  /** `response` as it stands, with `carried` laid over its headers. */
  static async of(response: Response, ownHeadersWin: boolean, carried: Record<string, string> = {}): Promise<IVisitorAnswer> {
    const headers: Record<string, string> = {};
    response.headers.forEach((value, name) => { headers[name.toLowerCase()] = value; });
    for (const [name, value] of Object.entries(carried)) headers[name.toLowerCase()] = value;
    return { status: response.status, headers, body: await response.text(), ownHeadersWin };
  }

  /**
   * The proxy's temporary redirect to `path` on the visitor's own host, never stored. Written as a path, the target
   * in the body, as Next writes a redirect its proxy makes.
   */
  static proxyRedirect(path: string, visited: URL): IVisitorAnswer {
    const wanted = new URL(path, visited);
    const target = `${wanted.pathname}${wanted.search}`;
    return { status: 307, headers: { 'cache-control': 'no-store', location: target }, body: target, ownHeadersWin: true };
  }

  /** The document's own redirect: 308 when it is permanent, else 307, with no body. */
  static redirect(location: string, permanent: boolean, carried: Record<string, string>): IVisitorAnswer {
    return { status: permanent ? 308 : 307, headers: { location, ...carried }, body: '', ownHeadersWin: false };
  }

  /** An address that resolves to nothing at all (not even the not-found page): a plain 404. */
  static notFound(carried: Record<string, string>): Promise<IVisitorAnswer> {
    return VisitorAnswer.of(new Response('Not Found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } }), false, carried);
  }
}
