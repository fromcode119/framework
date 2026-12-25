import { IDocumentRenderer } from '@core/documents/interfaces/document-renderer.interface';

/** The platform has no document browser: nothing is printed, and that is said, not hidden. */
export class UnconfiguredDocumentRenderer implements IDocumentRenderer {
  readonly configured = false;

  async pdf(): Promise<Buffer> {
    throw new Error('PDF documents are not set up on this platform (Settings → Integrations → PDF documents)');
  }
}
