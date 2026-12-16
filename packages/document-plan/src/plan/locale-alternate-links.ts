import { DynamicPageResolver } from '../resolution/dynamic-page-resolver';
import { FrontendLocaleService } from '../resolution/frontend-locale-service';
import { DefaultLocaleOnlyPaths, LocaleUrlStrategy } from '@fromcode119/core/client';

/**
 * The `hreflang` alternates of one page: the same path in every locale the site enables (admin
 * Settings → Localization), addressed the way the site's `locale_url_strategy` encodes a locale.
 *
 * The default locale keeps the bare path and is also `x-default`; any other locale gets its prefix
 * (`/en/services`) or its `?locale=` query. A site with one locale, or with the `none` strategy, has a
 * single address per page and therefore no alternates. The addresses are absolute and take the
 * origin of the page's canonical URL, so a page without a canonical gets none.
 *
 * A path under a prefix of the `default_locale_only_paths` setting exists in the default language only: it
 * has no alternates and its canonical stays the default-language address.
 */
export class LocaleAlternateLinks {
  static async build(path: string, canonical: string): Promise<Record<string, string> | undefined> {
    const origin = LocaleAlternateLinks.origin(canonical);
    if (!origin) return undefined;
    if (await LocaleAlternateLinks.isDefaultLocaleOnly(path)) return undefined;
    const { strategy, enabledLocales } = await DynamicPageResolver.getLocaleRoutingConfig();
    if (strategy === LocaleUrlStrategy.NONE || enabledLocales.size < 2) return undefined;
    const defaultLocale = await FrontendLocaleService.readDefaultLocale();
    if (!enabledLocales.has(defaultLocale)) return undefined;
    return LocaleAlternateLinks.links(origin, path, strategy, [...enabledLocales], defaultLocale);
  }

  /**
   * The canonical address of the page as read in `locale`. The head-data provider names the page's bare
   * address; left so, a `/bg` page told search engines it was a copy of the default language's.
   */
  static async canonical(canonical: string, locale: string): Promise<string> {
    const origin = LocaleAlternateLinks.origin(canonical);
    if (!origin || !locale) return canonical;
    const { strategy, enabledLocales } = await DynamicPageResolver.getLocaleRoutingConfig();
    if (strategy === LocaleUrlStrategy.NONE || !enabledLocales.has(locale)) return canonical;
    const address = new URL(canonical);
    if (await LocaleAlternateLinks.isDefaultLocaleOnly(address.pathname)) return canonical;
    const defaultLocale = await FrontendLocaleService.readDefaultLocale();
    if (locale === defaultLocale || enabledLocales.has(address.pathname.split('/')[1] || '')) return canonical;
    return `${origin}${LocaleAlternateLinks.localized(address.pathname, locale, strategy, defaultLocale)}`;
  }

  /** Whether the bare `path` is published in the default language only (the `default_locale_only_paths` setting). */
  static async isDefaultLocaleOnly(path: string): Promise<boolean> {
    const prefixes = DefaultLocaleOnlyPaths.parse(await DynamicPageResolver.readSettingValue(DefaultLocaleOnlyPaths.SETTING_KEY));
    return DefaultLocaleOnlyPaths.matches(path, prefixes);
  }

  static links(origin: string, path: string, strategy: LocaleUrlStrategy, locales: string[], defaultLocale: string): Record<string, string> {
    const bare = `/${String(path || '').replace(/^\/+/, '')}`;
    const languages: Record<string, string> = {};
    for (const locale of locales) {
      languages[locale] = `${origin}${LocaleAlternateLinks.localized(bare, locale, strategy, defaultLocale)}`;
    }
    languages['x-default'] = `${origin}${bare}`;
    return languages;
  }

  private static localized(bare: string, locale: string, strategy: LocaleUrlStrategy, defaultLocale: string): string {
    if (locale === defaultLocale) return bare;
    if (strategy === LocaleUrlStrategy.PATH) return bare === '/' ? `/${locale}` : `/${locale}${bare}`;
    return `${bare}?locale=${encodeURIComponent(locale)}`;
  }

  private static origin(canonical: string): string {
    try {
      return canonical ? new URL(canonical).origin : '';
    } catch {
      return '';
    }
  }
}
