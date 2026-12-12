/** What a cached document takes: the key it is kept under (null: never served from a cache) and the headers it leaves with. */
export interface IDocumentKey {
  cacheKey: string | null;
  /** The site's security headers and the Content-Security-Policy its proxy verdict carries, lower-case names. */
  headers: Record<string, string>;
  /** This request gets the document as Markdown (`DocumentFormat.markdown`); a copy kept for it is kept apart. */
  markdown: boolean;
}
