import { IDocumentPdfInput } from '@core/documents/interfaces/document-pdf-input.interface';

/**
 * The `context.documents` surface of {@link PluginContext}: a page a plugin wrote, printed as a PDF.
 *
 * The platform prints it (Settings → Integrations → PDF documents), because a plugin has no network to reach a
 * browser with. No script in the page runs, and it loads fonts and pictures only from the hosts the operator
 * listed; put anything else inside the page as a `data:` address.
 */
export interface IPluginContextDocuments {
  /** Whether the platform can print. When it cannot, offer something else rather than a button that fails. */
  status(): Promise<{ configured: boolean }>;
  /** Paper size and margins come from the page's own `@page` rule; A4 without margins when it has none. */
  pdf(input: IDocumentPdfInput): Promise<Buffer>;
}
