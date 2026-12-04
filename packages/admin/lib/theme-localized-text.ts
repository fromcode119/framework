/**
 * Names the theme variable that holds one language of a `localizedText` setting.
 *
 * The setting's own key is the default-language text; every other language lives in a sibling
 * variable named `<key>_<locale>` (for example `navCtaLabel` and `navCtaLabel_nl`). A theme reads
 * the active language the same way and falls back to the base key when that sibling is empty, so
 * nothing is invented: an empty language simply shows the default-language text.
 */
export class ThemeLocalizedText {
  /** The variable that stores `key` for `locale`. */
  static variableName(key: string, locale: string, defaultLocale: string): string {
    return locale === defaultLocale ? key : `${key}_${locale}`;
  }

  /** The text stored for one language, or an empty string. */
  static read(variables: Record<string, string>, key: string, locale: string, defaultLocale: string): string {
    return String(variables[ThemeLocalizedText.variableName(key, locale, defaultLocale)] ?? '');
  }

  /**
   * True when `variable` is the per-language store of a localized setting (`navCtaLabel_nl` for the
   * setting `navCtaLabel`). Those are edited through the setting's own control, so the Settings tab
   * must not list them a second time as bare text fields.
   */
  static isLanguageVariable(variable: string, localizedKeys: string[]): boolean {
    return localizedKeys.some((key) => variable.startsWith(`${key}_`) && /^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(variable.slice(key.length + 1)));
  }
}
