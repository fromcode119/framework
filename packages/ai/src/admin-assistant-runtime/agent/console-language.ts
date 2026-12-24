/** The console's language in words, for the model: `bg` is "Bulgarian". Nothing for a tag that names no language. */
export class ConsoleLanguage {
  static of(tag: string | undefined): string | null {
    try {
      return new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' }).of(String(tag)) ?? null;
    } catch {
      return null;
    }
  }
}
