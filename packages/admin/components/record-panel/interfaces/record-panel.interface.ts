/** What a page is told when it is drawn in the panel and not as the page itself. */
export interface IRecordPanel {
  /** The query of the record's own address. */
  search: string;
  /** Says, when asked, whether closing would lose something typed. */
  guard: (hasUnsaved: (() => boolean) | null) => void;
}
