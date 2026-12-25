import { IDocumentPdfInput } from '@core/documents/interfaces/document-pdf-input.interface';

/** What prints documents for the platform — see `DocumentsIntegrationDefinition`. */
export interface IDocumentRenderer {
  readonly configured: boolean;
  pdf(input: IDocumentPdfInput): Promise<Buffer>;
}
