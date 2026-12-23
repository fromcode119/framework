/** One record opened over the page: its own address, taken apart. */
export interface IRecordPanelEntry {
  /** As it stands in the address: path and query. */
  href: string;
  path: string;
  search: string;
  /** The route parameters its page would be given. */
  params: Record<string, string>;
  /** A person has a page of the console's own; everything else is a collection's record. */
  isPerson: boolean;
}
