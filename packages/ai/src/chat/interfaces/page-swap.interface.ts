/** Puts one place of a page into its new state, or back into the one the site sent. */
export interface IPageSwap {
  (isAfter: boolean): void;
}
