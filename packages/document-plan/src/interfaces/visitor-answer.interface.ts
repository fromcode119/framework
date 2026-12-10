/**
 * An answer the visitor gets as it stands, given where a document was asked for and none is to be drawn: a redirect,
 * a 400, the holding page, a miss. As the storefront's own server would send it before its header rules and its
 * compression, which the front applies itself.
 */
export interface IVisitorAnswer {
  status: number;
  /** Lower-case names. The headers the answer carries, the proxy's policy included. */
  headers: Record<string, string>;
  /** The body. Every such answer is the storefront's own text (a page, a target, a reason). */
  body: string;
  /**
   * True for an answer the proxy gave itself (a redirect, a 400, the holding page): the header rules fill in only
   * what it left unset. Otherwise the rules replace what it set, as they do on every routed answer.
   */
  ownHeadersWin: boolean;
}
