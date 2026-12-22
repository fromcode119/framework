/** One stage as the record page draws it. */
export interface IRecordStepView {
  name: string;
  label: string;
  /** Reached; a record that stopped is neither done nor waiting. */
  done: boolean;
  stopped: boolean;
  /** When it was reached; '' when that is not recorded. */
  date: string;
  /** The record the stage is about; '' when there is none to open. */
  href: string;
}
