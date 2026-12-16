/**
 * What the visitor's request says, as the document logic needs to read it — and nothing else.
 *
 * The logic that decides a storefront document (visibility, redirects, plan, render inputs) runs in more
 * than one host: inside the Next server today, inside the api's own process next. Each host supplies its
 * own reader, so none of that logic imports a framework's request API. A read outside a request rejects,
 * exactly as the host's own accessor does; a caller that tolerates "no request" catches it.
 */
export interface IRequestContext {
  /** The value of one cookie the visitor sent; '' when it is absent. */
  cookie(name: string): Promise<string>;

  /** The value of one request header (case-insensitive name); '' when it is absent. */
  header(name: string): Promise<string>;

  /** The visitor's network address as the host resolved it; absent where the host does not know it. */
  address?(): string;
}
