/**
 * What is typed in a search, as words: a name matches when it holds every one of them, in any order and
 * wherever in it they stand. Nothing typed matches everything.
 */
export class SearchWords {
  private readonly words: string[];

  constructor(typed: string) {
    this.words = SearchWords.fold(typed).split(/\s+/).filter(Boolean);
  }

  in(...texts: unknown[]): boolean {
    const text = SearchWords.fold(texts.map((one) => String(one ?? '')).join(' '));
    return this.words.every((word) => text.includes(word));
  }

  private static fold(value: string): string {
    return String(value ?? '').trim().toLocaleLowerCase();
  }
}
