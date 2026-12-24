import { ICollectionRecordStepCondition } from '@fromcode119/core/client';

/** Reads what a record says about itself, and tests what a collection declares against it. */
export class RecordValue {
  /** The value of a field, or of one name inside a structured field (`subjectKeys.orderNumber`), stored as an object or as its text. */
  static at(record: Record<string, any> | null | undefined, path: string): unknown {
    return path.split('.').reduce<any>((value, name, index) => {
      const held = index > 0 && typeof value === 'string' ? RecordValue.parsed(value) : value;
      return held && typeof held === 'object' ? held[name] : undefined;
    }, record);
  }

  /** Whether the record meets the condition, or every one of them. */
  static holds(condition: ICollectionRecordStepCondition | readonly ICollectionRecordStepCondition[], record: Record<string, any>): boolean {
    if (Array.isArray(condition)) return condition.every((each) => RecordValue.holds(each, record));
    const { field, in: allowed, notIn } = condition as ICollectionRecordStepCondition;
    const value = String(RecordValue.at(record, field) ?? '');
    return allowed ? allowed.includes(value) : !(notIn || []).includes(value);
  }

  private static parsed(text: string): unknown {
    try { return JSON.parse(text); } catch { return undefined; }
  }
}
