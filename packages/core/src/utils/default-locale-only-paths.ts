/**
 * Paths a site publishes in its default language only (Settings → Localization → "Default-language-only
 * paths"). The setting is a list of path prefixes, one per line or comma-separated: `/blog` covers `/blog`
 * and everything beneath it, never `/blogger`. Empty means every page exists in every enabled language.
 *
 * One owner for the storefront (hreflang, canonical, redirect) and the sitemap, so the two cannot disagree
 * about which pages have language twins.
 */
export class DefaultLocaleOnlyPaths {
  static readonly SETTING_KEY = 'default_locale_only_paths';

  /** The prefixes a stored setting value lists: leading slash, no trailing slash, the bare root dropped. */
  static parse(value: unknown): string[] {
    const text = typeof value === 'string' ? value : '';
    const prefixes = text
      .split(/[\n,]/)
      .map((item) => item.trim().replace(/[?#].*$/, '').replace(/\/+$/, ''))
      .filter(Boolean)
      .map((item) => (item.startsWith('/') ? item : `/${item}`));
    return [...new Set(prefixes)];
  }

  /** Whether `path` (a bare, language-free path; a query or fragment is ignored) lies under one of `prefixes`. */
  static matches(path: string, prefixes: string[]): boolean {
    if (!prefixes.length) return false;
    const clean = `/${String(path || '').replace(/[?#].*$/, '').replace(/^\/+/, '')}`.replace(/\/+$/, '') || '/';
    return prefixes.some((prefix) => clean === prefix || clean.startsWith(`${prefix}/`));
  }
}
