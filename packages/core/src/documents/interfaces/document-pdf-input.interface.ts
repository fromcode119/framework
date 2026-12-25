/** One document to print. */
export interface IDocumentPdfInput {
  /** The whole page, styles included. Scripts in it do not run. */
  html: string;
  /**
   * The source of a function `(body) => void` that lays the finished page out before it is printed — text that
   * has to continue on another page, for one. It runs once in the document, with nothing around it: it may use
   * the DOM and itself only.
   */
  arrange?: string;
}
