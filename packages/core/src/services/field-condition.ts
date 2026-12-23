import { IField } from '@core/interfaces/field.interface';

/**
 * A field's `admin.condition`: whether the field belongs on the form for the values the record holds.
 * The form and the server read it here, so a field the form does not show is never demanded by the server,
 * and a required one that is shown always is.
 */
export class FieldCondition {
  /** Conditions: a function `(data, siblingData) => boolean`, or `{ field, operator, value }`. None means shown. */
  static met(condition: any, data: any, fieldName?: string): boolean {
    if (!condition) return true;
    if (typeof condition === 'function') {
      try {
        return !!condition(data, data);
      } catch (error) {
        console.warn(`Condition function failed for ${fieldName || 'field'}:`, error);
        return true;
      }
    }
    if (typeof condition !== 'object' || Array.isArray(condition)) return true;

    const { field: path, operator, value } = condition;
    const actual = FieldCondition.read(data, path);
    switch (operator) {
      case 'equals':
        return actual === value;
      case 'notEquals':
        return actual !== value;
      case 'contains':
        return FieldCondition.contains(actual, value);
      case 'notContains':
        return !FieldCondition.contains(actual, value);
      case 'greaterThan':
        return Number(actual) > Number(value);
      case 'lessThan':
        return Number(actual) < Number(value);
      case 'exists':
        return !FieldCondition.isEmpty(actual);
      case 'notExists':
        return FieldCondition.isEmpty(actual);
      default:
        return true;
    }
  }

  /**
   * Required whatever the record holds, so its column may refuse NULL. A field required only while its
   * condition is met is checked when a record is saved: the records it does not apply to hold nothing in it.
   */
  static alwaysRequired(field: IField): boolean {
    return Boolean(field.required) && !field.admin?.condition;
  }

  /** The record as its form shows it: a field left untouched shows, and is saved with, its `defaultValue`. */
  static shown(fields: IField[], record: Record<string, unknown> | null | undefined): Record<string, unknown> {
    const shown: Record<string, unknown> = { ...(record || {}) };
    for (const field of fields) {
      if (!field.name || field.defaultValue === undefined) continue;
      if (FieldCondition.isEmpty(shown[field.name])) shown[field.name] = field.defaultValue;
    }
    return shown;
  }

  /** The value at a dotted path, `user.name`. */
  static read(source: any, path: string): any {
    if (!source || !path) return undefined;
    return path.split('.').reduce((held, part) => held && held[part], source);
  }

  private static contains(actual: unknown, value: unknown): boolean {
    return Array.isArray(actual) ? actual.includes(value) : String(actual || '').includes(String(value));
  }

  private static isEmpty(value: unknown): boolean {
    return value === undefined || value === null || value === '';
  }
}
