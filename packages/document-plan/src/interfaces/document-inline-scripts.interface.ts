/**
 * The inline browser scripts, as text. Each is a method's own source (`Function.prototype.toString`), which only a
 * process that runs the original TypeScript can produce, so the process that plans the document makes them and the one
 * that renders it takes them as data.
 */
export interface IDocumentInlineScripts {
  colorScheme: string;
  /** Marks on `<html>` whether the browser holds a session, before first paint. */
  session: string;
  earlyInteraction: string;
  /** The runtime boot trigger for the document's runtime script; empty when the document has none. */
  runtimeBoot: string;
}
