import { describe, expect, it } from 'vitest';
import { CollectionEditSaveMerge } from '@/components/collection/edit/view/collection-edit-save-merge';

/** A unit was sold while the record was open: the save must neither be refused for it nor undo it. */
describe('CollectionEditSaveMerge', () => {
  const opened = { stock: 5, name: 'Tee', variants: [{ key: 'S', stock: 5 }] };

  it('sends an untouched value as the record holds it now', () => {
    const merged = CollectionEditSaveMerge.of({ ...opened, name: 'Shirt' }, opened, { ...opened, stock: 4 });
    expect(merged).toEqual({ formData: { ...opened, name: 'Shirt', stock: 4 }, clashes: [] });
  });

  it('holds the save when the edited value itself moved', () => {
    const edited = { ...opened, variants: [{ key: 'S', stock: 9 }] };
    const merged = CollectionEditSaveMerge.of(edited, opened, { ...opened, stock: 4, variants: [{ key: 'S', stock: 4 }] });
    expect(merged.clashes).toEqual(['variants']);
    expect(merged.formData.variants).toEqual(edited.variants);
  });

  it('has nothing to hold when both sides came to the same value', () => {
    expect(CollectionEditSaveMerge.of({ ...opened, name: 'Shirt' }, opened, { ...opened, name: 'Shirt' }).clashes).toEqual([]);
  });
});
