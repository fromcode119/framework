import { IValuePair } from '@ai/chat/interfaces/value-pair.interface';

/** A changed value to be found on the page, under its number on the card. */
export interface IPagePlace {
  number: number;
  /** The field that holds it, for a page of the console. */
  field: string;
  pairs: IValuePair[];
}
