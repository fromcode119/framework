import { AdminI18n } from '@/lib/i18n/admin-i18n';
import { FieldDisplayLabel } from '@/lib/collection/field-display-label';
import { CollectionEditDirtyState } from '@/components/collection/edit/view/collection-edit-dirty-state.client';

/**
 * What a save sends when the record moved while its page was open: a sale took a unit, a schedule wrote
 * a figure, a colleague saved another field.
 *
 * The page sends the whole record, so it used to send back what it had read when it was opened. A
 * read-only value that had moved since was refused by the server, and the operator's own change with it.
 *
 * A field the operator did not touch goes as the record holds it NOW. A field they did touch goes as
 * typed, unless the record's own value of it moved too: saving that would undo the other change without
 * anyone seeing it, so it is named in `clashes` and the save is held.
 */
export class CollectionEditSaveMerge {
  /**
   * The form as it is to be sent, over the record read now. A clash refuses the save by name, and keeps
   * refusing it until the page is loaded again: the form still shows the value from before that change.
   */
  static async overCurrent(state: any, collection: any, read: () => Promise<Record<string, any> | null>): Promise<Record<string, any>> {
    const opened = state.pristineFormData;
    const current = opened ? await read() : null;
    if (!current) return state.formData;
    const { formData, clashes } = CollectionEditSaveMerge.of(state.formData, opened, current);
    if (!clashes.length) return formData;
    const label = clashes.map((name) => FieldDisplayLabel.of((collection?.fields || []).find((field: any) => field?.name === name) ?? { name })).join(', ');
    throw new Error(AdminI18n.t('collection.edit.changedMeanwhile', { label }));
  }

  static of(form: Record<string, any>, opened: Record<string, any>, current: Record<string, any>): { formData: Record<string, any>; clashes: string[] } {
    const formData = { ...form };
    const clashes: string[] = [];
    for (const [name, value] of Object.entries(current)) {
      if (CollectionEditSaveMerge.same(value, opened[name])) continue;
      if (CollectionEditSaveMerge.same(form[name], opened[name])) formData[name] = value;
      else if (!CollectionEditSaveMerge.same(form[name], value)) clashes.push(name);
    }
    return { formData, clashes };
  }

  /** An empty box over a value the record does not hold is not an edit. */
  private static same(a: unknown, b: unknown): boolean {
    return CollectionEditDirtyState.equal(a === '' ? null : a, b === '' ? null : b);
  }
}
