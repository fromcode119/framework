/** What the theme render of one document needs to know about it. */
export interface IDocumentRenderRequest {
  content: unknown;
  locale: string;
  contentClassName: string;
  contentStyle: Record<string, string> | null;
  notFoundPath?: string;
  requestPath: string;
  requestOrigin?: string;
  requestSearch?: string;
  resolutionPlugin?: string;
  resolutionType?: string;
}
