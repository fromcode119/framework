/**
 * A limit as it is stored: a whole number from 1 up, and anything else means there is none. Records
 * written by hand hold "no limit" as nothing, 0 or -1, and all three read the same.
 */
export class LimitValue {
  static of(value: unknown): number | null {
    const text = String(value ?? '').trim();
    if (!/^\d+$/.test(text)) return null;
    const count = Number(text);
    return Number.isSafeInteger(count) && count > 0 ? count : null;
  }
}
