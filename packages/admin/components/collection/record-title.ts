import { TimezoneUtils } from '@/lib/timezone';

/**
 * What a record is called by its own collection (`admin.useAsTitle`), as a person reads it.
 *
 * A collection may be titled by a moment (a planned send, a reading of the day). Printed as stored it
 * was `2027-06-12T23:00:00.000Z`, so a date title is written the way the console writes any date.
 */
export class RecordTitle {
  /** '' when the collection names no title field, or the record holds nothing in it. */
  static of(collection: any, doc: any): string {
    const name = String(collection?.admin?.useAsTitle || '');
    return name ? RecordTitle.read(collection, name, doc?.[name]) : '';
  }

  /** The value of one field as a title: '' for anything that is not plain text, a number or a date. */
  static read(collection: any, name: string, value: unknown): string {
    const text = value instanceof Date ? value.toISOString() : typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
    if (!text) return '';
    const type = String((collection?.fields || []).find((field: any) => field?.name === name)?.type || '');
    if (type === 'date') return TimezoneUtils.formatSystemDate(text, { dateStyle: 'medium' }, text);
    if (type === 'datetime') return TimezoneUtils.formatSystemDate(text, { dateStyle: 'medium', timeStyle: 'short' }, text);
    return text;
  }
}
