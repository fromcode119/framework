/**
 * Which of the things open over the page Escape closes: the last one opened, and only that one.
 *
 * Every sheet, dialog, menu and popover listens for Escape by itself, so one press used to close all of
 * them: a menu took the sheet it was opened in with it, and a sheet over a sheet took the one below,
 * with everything typed there.
 *
 * An open overlay carries its turn on its root as `data-fc-layer`. The document is asked, not a list
 * kept here, so one that went away without saying so never holds the key.
 */
export class OverlayLayer {
  private static turns = 0;

  private turn = 0;

  /** The mark for the overlay's root, asked for on every render: a new turn each time it opens. */
  mark(open: boolean): number | undefined {
    if (!open) this.turn = 0;
    else if (!this.turn) this.turn = ++OverlayLayer.turns;
    return this.turn || undefined;
  }

  /**
   * True when this press is this overlay's to answer. The press is then marked as answered: the page may
   * be drawn again before the next listener runs, and by then another overlay is the last one.
   */
  answers(event: KeyboardEvent): boolean {
    if (event.key !== 'Escape' || event.defaultPrevented || !this.turn) return false;
    const open = [...document.querySelectorAll('[data-fc-layer]')].map((node) => Number(node.getAttribute('data-fc-layer')));
    if (Math.max(...open) !== this.turn) return false;
    event.preventDefault();
    return true;
  }
}
