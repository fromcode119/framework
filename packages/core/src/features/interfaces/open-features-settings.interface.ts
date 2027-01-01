/** What a page is told about the site's features, beside the extensions' settings (`OPEN_FEATURES_NAMESPACE`). */
export interface IOpenFeaturesSettings {
  /** The features open to whoever asked for the page. */
  open: string[];
  /** The list is a signed-in person's own, so it need not be asked for again. */
  own?: boolean;
  /** A `VisitorPassState`, when there is something to do about the visitor's pass. */
  pass?: string;
}
