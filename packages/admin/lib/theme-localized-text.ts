import { LocalizationUtils } from '@fromcode119/core/client';

/**
 * Reads and writes the value of a `localizedText` theme variable.
 *
 * Theme variables are a string map end to end (the API refuses anything else), so the per-language
 * texts travel as ONE string: a JSON locale map. A plain string saved before the variable became
 * localized stays valid and is the default-language text. The theme resolves the same string with
 * `LocalizationUtils.resolveLabel`, so what this writes is exactly what that reads.
 */
export class ThemeLocalizedText {
  /** The text stored for one language; a plain string belongs to the default language. */
  static read(stored: string | undefined, locale: string, defaultLocale: string): string {
    const raw = String(stored ?? '');
    const map = LocalizationUtils.tryParseLocaleJson(raw);
    if (!map) return locale === defaultLocale ? raw : '';
    const entry = map[locale];
    return typeof entry === 'string' ? entry : '';
  }

  /**
   * The string to store after editing one language. Empty languages are dropped (never stored as
   * invented text); when only the default language has text it stays a plain string.
   */
  static write(stored: string | undefined, locale: string, text: string, defaultLocale: string): string {
    const raw = String(stored ?? '');
    const parsed = LocalizationUtils.tryParseLocaleJson(raw);
    const map: Record<string, string> = {};
    if (parsed) {
      for (const [code, entry] of Object.entries(parsed)) if (typeof entry === 'string') map[code] = entry;
    } else if (raw) {
      map[defaultLocale] = raw;
    }
    map[locale] = text;
    const filled = Object.entries(map).filter(([, entry]) => entry.trim() !== '');
    if (!filled.length) return '';
    if (filled.length === 1 && filled[0][0] === defaultLocale) return filled[0][1];
    return JSON.stringify(Object.fromEntries(filled));
  }
}
