/** A test on one of the record's own fields, or on one name inside a structured field (`address.type`): its value is one of `in`, or none of `notIn`. */
export interface ICollectionRecordStepCondition {
  readonly field: string;
  readonly in?: readonly string[];
  readonly notIn?: readonly string[];
}
