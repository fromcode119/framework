/**
 * How a server-side render reaches the api. Two implementations satisfy it — an HTTP call to the api's
 * address, and (next) an in-memory dispatch through the api's own application — and both pass the same
 * contract suite, so the render cannot tell them apart.
 *
 * The render loops over `prefixes()` and calls `fetch` for each, so a transport that has only one way in
 * returns one prefix. A `url` handed to `fetch` is a prefix followed by an api-relative path, or an
 * absolute address the caller already holds.
 */
export interface IApiTransport {
  /** Where an api path may be sent, in priority order; each is joined with the path to make a `fetch` url. */
  prefixes(): string[];

  /** The deployment's internal api address that the unversioned-prefix internal fetch is joined onto. */
  internalBase(): string;

  /** One call. Rejects when the api could not be reached; resolves with ANY status when it answered. */
  fetch(url: string, init: RequestInit): Promise<Response>;
}
