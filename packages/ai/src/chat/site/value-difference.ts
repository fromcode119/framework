import { IValuePair } from '@ai/chat/interfaces/value-pair.interface';
import { ValuePairs } from '@ai/chat/site/value-pairs';

/** What exactly becomes different, in as few words as say it: „26 декември" and „31 декември", not two sentences. */
export class ValueDifference {
  /** Longer than this is read in the row itself, not as a headline. */
  private static readonly SHORT = 28;

  /** The one difference all of these share, or nothing when they do not share one short enough. */
  static shared(pairs: IValuePair[]): IValuePair | null {
    const [first, ...rest] = pairs.map(ValueDifference.of);
    if (!first || rest.some((pair) => pair.before !== first.before || pair.after !== first.after)) return null;
    return Math.max(first.before.length, first.after.length) <= ValueDifference.SHORT ? first : null;
  }

  static of(pair: IValuePair): IValuePair {
    const before = ValuePairs.flat(pair.before).split(' ');
    const after = ValuePairs.flat(pair.after).split(' ');
    let start = 0;
    while (start < before.length - 1 && start < after.length - 1 && before[start] === after[start]) start += 1;
    let end = 0;
    while (end < before.length - start - 1 && end < after.length - start - 1 && before[before.length - 1 - end] === after[after.length - 1 - end]) end += 1;
    // A bare number says nothing without the word it counts.
    const bare = (words: string[]) => words.slice(start, words.length - end).every((word) => /^[\d.,:–-]+$/.test(word));
    if (end > 0 && bare(before) && bare(after)) end -= 1;
    const cut = (words: string[]) => words.slice(start, words.length - end).join(' ').replace(/[.,;:!?]+$/, '');
    const was = cut(before);
    const will = cut(after);
    return was === will ? { before: before.join(' '), after: after.join(' ') } : { before: was, after: will };
  }
}
