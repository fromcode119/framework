/** One step of the work a site that is not open yet can be at. */
export interface ISiteHoldingStage {
  /** The theme setting that holds the step's name; what the site's record stores. */
  value: string;
  label: string;
  note: string;
}
