/**
 * What the open page holds that is not saved yet, and who asks before it is lost.
 *
 * A page says so by holding a check; the prompt the console mounts once answers for every way out of the
 * page: a menu item, a link, the browser's Back, closing the tab. Leaving a half-written record used to
 * throw it away without a word, while the drawers beside it asked.
 */
export class UnsavedWork {
  static readonly shared = new UnsavedWork();
  /** Sent on `window` when Back or Forward was pressed, before the router hears it (see BrowserBack). */
  static readonly BACK_EVENT = 'fc:browser-back';

  private readonly holds = new Set<() => boolean>();
  private asker: ((leave: () => void) => void) | null = null;

  /** `hasUnsaved` is asked at the moment of leaving. Returns the release. */
  hold(hasUnsaved: () => boolean): () => void {
    this.holds.add(hasUnsaved);
    return () => { this.holds.delete(hasUnsaved); };
  }

  get isHeld(): boolean {
    return [...this.holds].some((hasUnsaved) => hasUnsaved());
  }

  /** Given by the one prompt the console mounts. */
  attach(asker: ((leave: () => void) => void) | null): void {
    this.asker = asker;
  }

  /** Leaves now, or once the operator agreed to lose what is not saved. */
  leave(go: () => void): void {
    if (this.asker && this.isHeld) this.asker(go); else go();
  }

  /** Whether `href` is another page than the open one: a drawer or a section only changes the query. */
  static isAnotherPage(href: string): boolean {
    const target = new URL(href, window.location.href);
    return target.origin !== window.location.origin || target.pathname !== window.location.pathname;
  }
}
