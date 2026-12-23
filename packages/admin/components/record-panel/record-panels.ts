/**
 * The way into the panel for everything that leads to another record.
 *
 * A linked record used to replace the page, so reading an order's invoice meant losing the order. It
 * opens over the page now, in the same drawer a section is edited in, and the page under it reads itself
 * again when something in the panel was saved.
 */
export class RecordPanels {
  static readonly shared = new RecordPanels();

  private opener: ((href: string) => boolean) | null = null;
  private readonly listeners = new Set<() => void>();
  /** The address of the record on top; null while only the page itself is there. */
  top: string | null = null;

  /** Given by the one host the console mounts; false from it means "not a record I can draw". */
  attach(opener: ((href: string) => boolean) | null): void {
    this.opener = opener;
  }

  /** Opens the record over the page, or leaves for its address when it cannot be drawn here. */
  follow(href: string, leave: (href: string) => void): void {
    if (!this.opener?.(href)) leave(href);
  }

  /** A record was written; whatever is under the panel may show it. */
  wrote(): void {
    if (this.top !== null) this.listeners.forEach((listener) => listener());
  }

  /** `path`: the panel record asking, or null for the page itself. */
  isTop(path: string | null): boolean {
    return this.top === path;
  }

  onWrite(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}
