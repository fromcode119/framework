/**
 * An answer the visitor gets as it stands, given where a document was asked for and none is to be drawn: a redirect,
 * a 400, the holding page, a miss. As the storefront's own server would send it before its header rules and its
 * compression, which the front applies itself.
 */
export interface IVisitorAnswer {
  status: number;
  /** Lower-case names. The headers the answer carries, the proxy's policy included. */
  headers: Record<string, string>;
  /** The body. Every such answer is the storefront's own text (a page, a target, a reason, a file's text). */
  body: string;
  /**
   * A file the storefront ships under its `public/` (a path from that root), sent as the body instead of `body`; when
   * the storefront has no such file, the answer is a 204 with the same cache rule and no type. Only for bytes that are
   * no text (the platform's icon).
   */
  publicFile?: string;
  /**
   * True for an answer the proxy gave itself (a redirect, a 400, the holding page): the header rules fill in only
   * what it left unset. Otherwise the rules replace what it set, as they do on every routed answer.
   */
  ownHeadersWin: boolean;
}
