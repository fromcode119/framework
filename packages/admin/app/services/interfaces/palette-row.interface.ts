/** One line of the big search: a page or a record, and where it opens. */
export interface IPaletteRow {
  id: string;
  label: string;
  /** Beside the label: the section a page is in, or the kind of record it is. */
  hint?: string;
  path: string;
  mount: string;
}
