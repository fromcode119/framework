import { StorefrontPageKind } from '@fromcode119/core/client';

/** The document an address resolved to: its content, the route that produced it, and the language it is in. */
export interface IDocumentTarget {
  content: unknown;
  resolutionType: string | undefined;
  resolutionPlugin?: string;
  url: string;
  requestPath: string;
  requestOrigin: string;
  requestSearch: string;
  layoutName: string;
  pageKind: StorefrontPageKind;
  locale: string;
  status?: number;
  notFoundPath?: string;
  contentPreview?: boolean;
  /** A page no search engine may list, whatever its content says: its address carries a credential. */
  unlisted?: boolean;
}
