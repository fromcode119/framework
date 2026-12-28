import { StorefrontDocumentContract } from '@/lib/document/storefront-document-contract';

/**
 * Finds what the visitor touched before the runtime booted, on the page as it stands now.
 *
 * The place was recorded in the server's markup. A page hydrated in place still has it there. One handed
 * over by `ServerMarkupHandoff` holds two copies for a moment, the server's on top and the live one under
 * it, each one step further down, and both carry {@link PAGE_ATTRIBUTE}.
 */
export class EarlyPlace {
  /** On each element that stands where `#fc-root` stood in the server's markup. */
  static readonly PAGE_ATTRIBUTE = 'data-fc-page-copy';

  /** Every element at that place; the live page's own comes first. */
  static all(doc: Document, path: string): Element[] {
    const root = `[id="${StorefrontDocumentContract.ROOT_ID}"]>`;
    const handedOver = doc.querySelector(`[${EarlyPlace.PAGE_ATTRIBUTE}]`) !== null;
    if (!handedOver || !path.startsWith(root)) return Array.from(doc.querySelectorAll(path));
    return Array.from(doc.querySelectorAll(`[${EarlyPlace.PAGE_ATTRIBUTE}]>${path.slice(root.length)}`));
  }

  /** The one a held tap or submission is played back on. */
  static live(doc: Document, path: string): Element | null {
    return EarlyPlace.all(doc, path)[0] ?? null;
  }
}
