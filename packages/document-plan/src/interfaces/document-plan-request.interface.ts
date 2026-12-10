/** What resolution found for one request: the input a document plan is gathered from. */
export interface IDocumentPlanRequest {
  content: unknown;
  resolutionType: string | undefined;
  resolutionPlugin?: string;
  url: string;
  requestSearch: string;
  layoutName: string;
  /** The page kind's value (`home`, `content`, `not-found`). */
  pageKind: string;
  locale: string;
  status?: number;
  notFoundPath?: string;
  contentPreview?: boolean;
  /** A page no search engine may list, whatever its content says: its address carries a credential. */
  unlisted?: boolean;
}
