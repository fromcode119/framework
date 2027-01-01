/** One page a visitor can open, as `context.collections.publicPages()` answers it. Plain data. */
export interface ICollectionPublicPage {
  title: string;
  /** The address it is shown at, as its owner resolves it. */
  path: string;
  /** What its owner calls such pages, in the site's language. */
  kind: string;
}
