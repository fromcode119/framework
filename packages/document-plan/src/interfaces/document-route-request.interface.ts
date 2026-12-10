/** The visited address, as the routing of a document reads it. */
export interface IDocumentRouteRequest {
  /** The path's segments, decoded and without empty ones. */
  segments: string[];
  /** `/` followed by the segments. */
  pathname: string;
  searchParams: Record<string, string | string[] | undefined>;
  /** The query string as the visitor sent it (`?a=1`, or empty). */
  search: string;
  /** The public origin the visitor requested. */
  origin: string;
}
