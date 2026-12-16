import { IDocumentPlanAnswer } from './document-plan-answer.interface';

/** A document planned where it was asked for: the plan as data, and the headers the document is to leave with. */
export interface IPlannedDocument {
  answer: IDocumentPlanAnswer;
  /** The site's security headers and the Content-Security-Policy its proxy verdict carries, lower-case names. */
  headers: Record<string, string>;
  /** This request gets the document as Markdown (`DocumentFormat.markdown`). */
  markdown: boolean;
}
