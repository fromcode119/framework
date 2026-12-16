import { Metadata } from 'next';
import { IDocumentMetadata } from '@fromcode119/document-plan';

/**
 * A document's head as Next's `generateMetadata` takes it. `IDocumentMetadata` is the same vocabulary
 * stated without Next's types, so this is the one place the two meet.
 */
export class NextDocumentMetadata {
  static of(metadata: IDocumentMetadata): Metadata {
    return metadata as Metadata;
  }
}
