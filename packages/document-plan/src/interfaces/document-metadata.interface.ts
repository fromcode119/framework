/**
 * A document's head, as data: title, description, share cards, canonical and alternates, robots, icons
 * and the named meta tags. Its fields follow the metadata vocabulary the storefront has always produced,
 * so a host that renders the head itself and a host that hands it to its framework read the same object.
 */
export interface IDocumentMetadata {
  /** A plain title, or `{ absolute }` for a page that names itself, or `{ default, template }` for the site. */
  title?: string | Record<string, string>;
  description?: string;
  keywords?: string[];
  verification?: Record<string, unknown>;
  other?: Record<string, string>;
  alternates?: Record<string, unknown>;
  robots?: Record<string, boolean>;
  openGraph?: Record<string, unknown>;
  twitter?: Record<string, unknown>;
  icons?: Record<string, string>;
}
