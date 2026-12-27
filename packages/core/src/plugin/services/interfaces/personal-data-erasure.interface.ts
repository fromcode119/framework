import { IPersonalDataKeptNote } from '@core/plugin/services/interfaces/personal-data-kept-note.interface';

/** What one dataset did. The four counts are the whole outcome: nothing is implied by omission. */
export interface IPersonalDataErasure {
  strategy: string;
  erased: number;
  anonymised: number;
  retained: number;
  remaining: number;
  /** Why, in English: what the evidence record keeps. */
  retainedReason?: string;
  /** The same for a screen to word in its reader's language. */
  retainedNote?: IPersonalDataKeptNote;
}
