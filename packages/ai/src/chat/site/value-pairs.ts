import { IValuePair } from '@ai/chat/interfaces/value-pair.interface';

/**
 * The pieces of a value a visitor could see, each beside what replaces it.
 *
 * A page's blocks, an HTML text and a plain price all come down to pieces of text: only the ones that
 * differ are of interest, and a piece that exists on one side only has nothing to be compared with.
 */
export class ValuePairs {
  static of(before: unknown, after: unknown): IValuePair[] {
    if (before === null || before === undefined || after === null || after === undefined) return [];
    if (typeof before === 'object' && typeof after === 'object') {
      return Object.keys(before).flatMap((key) => ValuePairs.of((before as any)[key], (after as any)[key]));
    }
    if (typeof before === 'object' || typeof after === 'object' || typeof before === 'boolean') return [];
    const was = ValuePairs.lines(String(before));
    const will = ValuePairs.lines(String(after));
    if (was.length !== will.length) return was.length && will.length ? [{ before: was.join('\n'), after: will.join('\n') }] : [];
    return was.map((line, index) => ({ before: line, after: will[index] })).filter((pair) => pair.before !== pair.after);
  }

  /** The text of each paragraph, heading or list row, without its tags. */
  static lines(value: string): string[] {
    const text = /<\/?[a-z][^>]*>/i.test(value)
      ? new DOMParser().parseFromString(value.replace(/<(br|\/p|\/li|\/h\d|\/div|\/td)\b[^>]*>/gi, '$&\n'), 'text/html').body.textContent ?? ''
      : value;
    return text.split('\n').map(ValuePairs.flat).filter(Boolean);
  }

  /** One space where a page or an editor may have several, a line break or a hard space. */
  static flat(text: string): string {
    return text.replace(/\s+/g, ' ').trim();
  }
}
