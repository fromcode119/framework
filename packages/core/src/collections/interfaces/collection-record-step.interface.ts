import { ICollectionRecordStepCondition } from '@core/collections/interfaces/collection-record-step-condition.interface';

/**
 * One stage a record passes through, shown on the line of stages under its title.
 *
 * A step is reached when its date is filled in, when its condition holds, or — a step that names neither —
 * when a linked record of its `part` exists. Its date is the field's, or that linked record's own; a step
 * reached without either is shown without a date, because none is known.
 */
export interface ICollectionRecordStep {
  /** Names the step for translation: `admin.collections.<collection>.record.steps.<name>`. */
  readonly name: string;
  readonly label: string;
  /** The date field that says when it happened. */
  readonly field?: string;
  readonly when?: ICollectionRecordStepCondition;
  /** The part of the linked records (`admin.recordLinks`) the step is about; the step opens that record. */
  readonly part?: string;
  /** Records the step does not apply to leave it out: an order with nothing to deliver is never shipped. */
  readonly only?: ICollectionRecordStepCondition;
}
