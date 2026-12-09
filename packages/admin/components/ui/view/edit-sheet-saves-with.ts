/**
 * Work inside an edit sheet that is written by an action of its own, and written by the sheet's Save too.
 *
 * Some fields keep a record other than the one the sheet saves — a record of their own that other
 * actions move as well — so the form cannot carry their change. Before this they had a second
 * button of their own and held the sheet's Save until it was pressed (`EditSheetUnsaved`): two saves in
 * one drawer, and a refusal to find at the bottom. Such a field marks the block that holds its pending
 * change and listens on it for `EVENT`; the sheet's Save sends that event to every marked block in turn,
 * waits for the save each one answers with, and saves the sheet only when all of them succeeded. A save
 * that fails rejects, and its reason is shown above the buttons with the sheet left open.
 *
 * An event on the block, not a registry: an extension's bundle may carry its own copy of this class, and
 * an event reaches the field whichever copy marked it. A marked block that answers nothing is refused,
 * never skipped — a change the operator typed is not dropped in silence.
 */
export class EditSheetSavesWith {
  static readonly ATTRIBUTE = 'data-fc-saves-with-sheet';
  static readonly EVENT = 'fc-sheet-save';

  /** The attribute to spread on the block while it holds a pending change: `{...EditSheetSavesWith.mark()}`. */
  static mark(): Record<string, string> {
    return { [EditSheetSavesWith.ATTRIBUTE]: '' };
  }

  /** Inside the field's listener for `EVENT`: hands the sheet the save it must wait for. */
  static answer(event: Event, save: Promise<unknown>): void {
    (event as CustomEvent<{ saves: Promise<unknown>[] }>).detail?.saves?.push(save);
  }

  /** True when a block inside `root` holds a change the sheet's Save must write first. */
  static pending(root: ParentNode | null | undefined): boolean {
    return Boolean(root?.querySelector(`[${EditSheetSavesWith.ATTRIBUTE}]`));
  }

  /** Saves each marked block inside `root`, one after another: null when all succeeded, else why one did not ('' when it gave no reason). */
  static async run(root: ParentNode | null | undefined): Promise<string | null> {
    for (const node of Array.from(root?.querySelectorAll(`[${EditSheetSavesWith.ATTRIBUTE}]`) ?? [])) {
      const detail = { saves: [] as Promise<unknown>[] };
      node.dispatchEvent(new CustomEvent(EditSheetSavesWith.EVENT, { detail }));
      if (!detail.saves.length) return '';
      try {
        await Promise.all(detail.saves);
      } catch (error: unknown) {
        return String((error as Error)?.message ?? error ?? '').trim();
      }
    }
    return null;
  }
}
