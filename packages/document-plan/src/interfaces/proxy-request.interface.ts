/**
 * The visitor's request as the storefront's proxy rules read it, before any page runs: the method, the
 * path and query as asked, and the headers and cookies sent. Synchronous, because every host has the
 * whole request in hand at that point. A host adapts its own request object to this.
 */
export interface IProxyRequest {
  readonly method: string;

  /** The path as requested, still percent-encoded. */
  readonly pathname: string;

  /** The query string with its leading `?`, or ''. */
  readonly search: string;

  /** One request header (case-insensitive name); '' when absent. */
  header(name: string): string;

  /** One cookie's value; null when the visitor did not send it (an empty value is still sent). */
  cookie(name: string): string | null;
}
