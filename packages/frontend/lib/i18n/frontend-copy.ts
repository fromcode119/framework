import { LocalizationUtils } from '@fromcode119/core/client';
import en from '@/i18n/en.json';

/**
 * The storefront framework's own words — the banners, the sign-in fallbacks, the account cards, the
 * maintenance screen — in `packages/frontend/i18n/<locale>.json`.
 *
 * The locale is PASSED, never guessed: most of these render on the server, where there is no
 * `document`, so the caller hands over the locale it already resolved for `<html lang>`. Reading it
 * anywhere else would render English on the server and another language in the browser. Client-only
 * views pass {@link documentLocale}. English is built in; every other language is registered by `FrontendCopyLocales` on the server and, in a browser, from the document (only the page's own language).
 */
export class FrontendCopy {
  private static readonly PACKS: Record<string, Record<string, unknown>> = { en };

  /** Adds a language. The server registers every one; a browser only the language its document is in. */
  static register(locale: string, pack: Record<string, unknown> | undefined): void {
    const short = LocalizationUtils.normalizeLocaleCode(locale, { short: true });
    if (!short || !pack || !Object.keys(pack).length) return;
    FrontendCopy.PACKS[short] = pack;
  }

  /** `key` in `locale`, falling back to English and then to the key; `{{name}}` placeholders filled from `vars`. */
  static t(locale: string | undefined, key: string, vars?: Record<string, unknown>): string {
    const short = LocalizationUtils.normalizeLocaleCode(locale || FrontendCopy.documentLocale(), { short: true }) || 'en';
    const text = FrontendCopy.lookup(FrontendCopy.PACKS[short], key) ?? FrontendCopy.lookup(FrontendCopy.PACKS.en, key) ?? key;
    return Object.entries(vars || {}).reduce((out, [name, value]) => out.split(`{{${name}}}`).join(String(value ?? '')), text);
  }

  /** The `<html lang>` of the page, for views that only ever render in the browser. */
  static documentLocale(): string {
    return globalThis.document?.documentElement?.lang || 'en';
  }

  private static lookup(pack: Record<string, unknown> | undefined, key: string): string | undefined {
    const value = key.split('.').reduce<unknown>((node, part) => (node && Object.prototype.toString.call(node) === '[object Object]' ? (node as Record<string, unknown>)[part] : undefined), pack);
    return Object.prototype.toString.call(value) === '[object String]' ? String(value) : undefined;
  }
}
