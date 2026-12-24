import { ICollectionRecordStepCondition } from '@core/collections/interfaces/collection-record-step-condition.interface';

/**
 * One stage a record passes through, shown on the line of stages under its title.
 *
 * What says it was reached, the first of these the step names: its condition; its date field, filled in; a
 * linked record of its `part`. The day is the date field's, else the one that linked record gives for the
 * step (`dates`, by the step's `name`). A step reached on a day nobody recorded is shown without a date.
 */
export interface ICollectionRecordStep {
  /** The stage in shared vocabulary (`paid`, `shipped`), and its key for translation: `admin.collections.<collection>.record.steps.<name>`. */
  readonly name: string;
  readonly label: string;
  /** The date field that says when it happened. */
  readonly field?: string;
  readonly when?: ICollectionRecordStepCondition;
  /** The part of the linked records (`admin.recordLinks`) the step is about; the step opens that record. */
  readonly part?: string;
  /** Records the step does not apply to leave it out: an order with nothing to deliver is never shipped. Several conditions must all hold. */
  readonly only?: ICollectionRecordStepCondition | readonly ICollectionRecordStepCondition[];
}
