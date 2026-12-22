/** One collection that holds records of the record on screen, and the field that says so. */
export interface IBackLink {
  collection: any;
  field: any;
  /** The same collection points here twice, so the field's name is part of the card's title. */
  named: boolean;
  /** What that field holds for this record: its id, or the email of the person it is. */
  value: string;
  /** Whether one can be added from here: only where the field points at this record. */
  addable: boolean;
}
