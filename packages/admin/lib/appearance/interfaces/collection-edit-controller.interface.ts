import { ReactNode } from 'react';
import { ICollectionEditSection } from '@/lib/appearance/interfaces/collection-edit-section.interface';

/**
 * What an appearance's own record editor is given: the record's layout, a way to draw each field, and
 * the page's own save and delete.
 *
 * The appearance owns the arrangement (its header, its cards, its buttons). The framework keeps
 * everything that decides what happens: each field is drawn by the admin's own `FieldRenderer` wired to
 * this page's state, `save` runs the same validated write as the standard editor, and `requestDelete`
 * opens the framework's own confirmation. Which actions are offered follows the person's role exactly as
 * on the standard page.
 */
export interface ICollectionEditController {
  /** The collection's admin metadata, as the standard editor reads it. */
  collection: Record<string, any>;
  /** The record's display title; empty for a record not yet saved. */
  title: string;
  isNew: boolean;
  /** The collection's list screen, for a back link. */
  listHref: string;
  /** Main sections first, then the ones the standard editor shows in its sidebar. */
  sections: ICollectionEditSection[];
  /**
   * What else the record holds and `sections` does not draw yet: one row per section with fields above the
   * everyday level (`admin.level`), its title and how many fields it adds. Empty for a record not yet saved.
   * An editor that offers none of these leaves those fields out of reach, so each row needs a way in.
   */
  more: Array<{ key: string; title: string; count: number }>;
  /** Opens one `more` section: it then arrives in `sections` with all its fields, and the address keeps it open. */
  openMore: (key: string) => void;
  /** Draws one field from `sections` through the admin's own renderer, bound to this record. */
  renderField: (field: ICollectionEditSection['fields'][number]) => ReactNode;
  /** The record's values as they stand in the form, saved or not; what a preview of the record is drawn from. */
  values: Record<string, unknown>;
  /**
   * Changes one field in the form, exactly as typing into that field's own control would: it marks the
   * record dirty and is written by `save`, through the same validation. For a control the appearance draws
   * itself (a picker, a suggestion that adds a word) where `renderField` is not the shape it wants.
   */
  setValue: (name: string, value: unknown) => void;
  save: () => void;
  requestDelete: () => void;
  saving: boolean;
  /** Whether the form differs from the loaded or last saved record. */
  isDirty: boolean;
  /** The failure to show, already worded for a person. Empty when there is none. */
  error: string;
  /** A notice to show, such as "saved". Empty when there is none. */
  notice: string;
  canSave: boolean;
  canDelete: boolean;
}
