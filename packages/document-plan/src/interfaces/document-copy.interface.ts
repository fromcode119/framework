/**
 * The host's own words, looked up by key in a locale. The document logic names a key (a framework page's
 * title, say) and the host that owns the language packs answers; nothing here ships copy of its own.
 */
export interface IDocumentCopy {
  /** `key` in `locale`, as the host's packs have it. */
  t(locale: string, key: string): string;
}
