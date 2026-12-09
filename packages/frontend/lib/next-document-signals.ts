import { notFound, permanentRedirect, redirect } from 'next/navigation';
import { DocumentNotFound, DocumentRedirect } from '@fromcode119/document-plan';

/**
 * Turns the document logic's host-neutral signals into Next's own. Wrap the outermost call of a route or
 * page: the logic throws `DocumentRedirect` / `DocumentNotFound`, and Next only understands its own.
 */
export class NextDocumentSignals {
  static async translate<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof DocumentRedirect) return error.permanent ? permanentRedirect(error.location) : redirect(error.location);
      if (error instanceof DocumentNotFound) return notFound();
      throw error;
    }
  }
}
