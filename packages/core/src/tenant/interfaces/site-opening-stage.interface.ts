/** One step of the work on a site that is not open yet, in the words its theme gives it. */
export interface ISiteOpeningStage {
  /** The theme setting that holds the words, which is also how the step is saved. */
  value: string;
  label: string;
  note: string;
  done: boolean;
  current: boolean;
}
