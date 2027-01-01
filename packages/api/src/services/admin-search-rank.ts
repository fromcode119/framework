/**
 * How well a found record answers the words typed: lower is better.
 *
 * A record is looked up by the number a person reads on it, and a person types "818" for `ORD-000818`. So
 * a name that IS the words, or whose number is, comes first; then one that starts with them, holds them as
 * a word, or merely contains them; last a record matched on some other field, where the words are usually a
 * piece of a longer code.
 */
export class AdminSearchRank {
  static readonly EXACT = 0;
  static readonly NUMBER = 1;
  static readonly STARTS = 2;
  static readonly WORD = 3;
  static readonly CONTAINS = 4;
  static readonly ELSEWHERE = 5;

  static of(query: string, name: unknown): number {
    const words = AdminSearchRank.fold(query);
    const text = AdminSearchRank.fold(name);
    if (!words || !text) return AdminSearchRank.ELSEWHERE;
    if (text === words) return AdminSearchRank.EXACT;
    if (AdminSearchRank.isNumberOf(words, text)) return AdminSearchRank.NUMBER;
    if (text.startsWith(words)) return AdminSearchRank.STARTS;
    if (text.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(words))) return AdminSearchRank.WORD;
    return AdminSearchRank.holds(query, [name]) ? AdminSearchRank.CONTAINS : AdminSearchRank.ELSEWHERE;
  }

  /** Whether the texts together hold every word typed, in any order: a name and a surname are two fields. */
  static holds(query: string, texts: unknown[]): boolean {
    const text = texts.map(AdminSearchRank.fold).join(' ');
    return AdminSearchRank.words(query).every((word) => text.includes(word));
  }

  static words(query: string): string[] {
    return AdminSearchRank.fold(query).split(/\s+/).filter(Boolean);
  }

  /** `818` is the number of `ord-000818`: the digits the name ends in, without the zeros that pad them. */
  private static isNumberOf(words: string, text: string): boolean {
    if (!/^#?\d+$/.test(words)) return false;
    const ending = /^[^\d]*?(\d+)$/.exec(text)?.[1];
    return ending !== undefined && ending.replace(/^0+/, '') === words.replace(/^#?0*/, '');
  }

  private static fold(value: unknown): string {
    return String(value ?? '').trim().toLocaleLowerCase();
  }
}
