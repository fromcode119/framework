import { ITranslationMap } from '@core/interfaces/translation-map.interface';
import { RequestContextUtils } from '@core/context/request-context';

export class I18nManager {
  public translations: Map<string, ITranslationMap> = new Map();
  private currentLocale: string;
  private revisionCount = 0;

  constructor(defaultLocale: string = 'en') {
    this.currentLocale = defaultLocale;
  }

  registerTranslations(locale: string, namespace: string, translations: ITranslationMap) {
    if (!this.translations.has(locale)) {
      this.translations.set(locale, {});
    }
    const localeMap = this.translations.get(locale)!;
    localeMap[namespace] = translations;
    this.revisionCount += 1;
  }

  /**
   * Bumped on every registration, so a caller that derives something costly from the translations
   * (the serialized `/system/i18n` body) can tell whether what it holds is still current.
   */
  revision(): number {
    return this.revisionCount;
  }

  setLocale(locale: string) {
    this.currentLocale = locale;
  }

  /**
   * The platform's configured default locale — seeded from the `default_locale` system setting at boot
   * (admin Settings → Localization). Use this for server-rendered legal/official documents (invoices,
   * payout statements) that must render in the PLATFORM language, not the viewer's request locale.
   */
  getDefaultLocale(): string {
    return this.currentLocale;
  }

  translate(key: string, params: Record<string, any> = {}, locale?: string): string {
    const targetLocale = locale || RequestContextUtils.getLocale() || this.currentLocale;
    const localeMap = this.translations.get(targetLocale) || this.translations.get('en');
    
    if (!localeMap) return key;

    let value: any = localeMap;
    const parts = key.split('.');
    
    for (const part of parts) {
      if (value && typeof value === 'object' && part in value) {
        value = value[part];
      } else {
        return key;
      }
    }

    if (typeof value !== 'string') return key;

    // Handle variables: {{name}}
    return value.replace(/\{\{(.+?)\}\}/g, (_, match) => {
      const paramKey = match.trim();
      return params[paramKey] !== undefined ? String(params[paramKey]) : `{{${paramKey}}}`;
    });
  }

  /**
   * The plain-text entries directly under a key, as `{ name: text }` — a dictionary's own list of names
   * (what a plugin calls the keys of a structured field), read without anyone listing them in code.
   * Falls back to English per entry, like {@link translate}.
   */
  entries(key: string, locale?: string): Record<string, string> {
    const read = (map: unknown): Record<string, string> => {
      let value: any = map;
      for (const part of key.split('.')) {
        if (!value || typeof value !== 'object' || !(part in value)) return {};
        value = value[part];
      }
      if (!value || typeof value !== 'object') return {};
      return Object.fromEntries(Object.entries(value).filter(([, text]) => typeof text === 'string' && text.trim()).map(([name, text]) => [name, String(text).trim()]));
    };
    const targetLocale = locale || RequestContextUtils.getLocale() || this.currentLocale;
    return { ...read(this.translations.get('en')), ...read(this.translations.get(targetLocale)) };
  }

  /**
   * A settings text in another language, found by its English. A plugin builds its settings form once, at
   * start, through keys of its own (`settings.*`): what reaches the console is the finished English, and
   * the translation lying beside it under the same key was never shown. '' when there is none.
   */
  settingText(prefix: string, english: string, locale: string): string {
    const find = (from: any, to: any, inSettings: boolean): string => {
      for (const [name, value] of Object.entries(from && typeof from === 'object' ? from : {})) {
        const other = to && typeof to === 'object' ? to[name] : undefined;
        const found = typeof value === 'string'
          ? (inSettings && value.trim() === english.trim() && typeof other === 'string' ? other.trim() : '')
          : find(value, other, inSettings || name === 'settings');
        if (found) return found;
      }
      return '';
    };
    return find(this.translations.get('en')?.[prefix], this.translations.get(locale)?.[prefix], false);
  }

  translateOrFallback(
    key: string,
    fallback: string,
    params: Record<string, any> = {},
    locale?: string,
  ): string {
    const translated = String(this.translate(key, params, locale) || '').trim();
    if (!translated || translated === key) {
      return String(fallback || '').trim();
    }

    return translated;
  }
}
