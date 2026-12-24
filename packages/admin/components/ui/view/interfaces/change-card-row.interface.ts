import { ReactNode } from 'react';

/** One value on a `ChangeCard`. */
export interface IChangeCardRow {
  id: string;
  /** The number it carries here and on the page beside the card. */
  number: number;
  label: ReactNode;
  /** Where it stands: the page, the record. */
  place?: ReactNode;
  /** Left out when the card's headline already says what changes. */
  before?: ReactNode;
  after?: ReactNode;
  /** Whether it goes with the rest; without it the row has nothing to tick. */
  ticked?: boolean;
  /** It was not carried out: refused, taken back or left out. */
  quiet?: boolean;
}
