import { RuntimeConstants } from '@fromcode119/core/client';
import { IThemeLcpConfig } from '../../interfaces/theme-lcp-config.interface';
import { ThemePrefetchFromPageConfig } from './theme-prefetch-from-page-config';

export class ThemePrefetchApiEntry {
  declare key: string;
  declare pluginSlug: string;
  declare path?: string;
  declare query?: Record<string, string>;
  /** Optional LCP image extraction config for server-side `<link rel="preload" as="image">` */
  declare lcp?: IThemeLcpConfig;
  /**
   * Per-page prefetch: derive an extra query param from the resolved page document.
   * Entries WITH `fromPage` are skipped by the static per-request prefetch pass
   * (ThemeDataPrefetcher) and instead fetched by PageDocPrefetcher, which has the
   * resolved document; their payloads are merged into the page's prefetch JSON (`PagePrefetch`)
   * from the page body before the theme boots.
   */
  declare fromPage?: ThemePrefetchFromPageConfig;
  /**
   * A block type: the entry is fetched only for a page whose content holds that block, by PageDocPrefetcher.
   * For a payload too large to put in every page, such as a full index listed on one of them.
   */
  declare block?: string;
  /**
   * Page slugs: the entry is fetched only for those pages, by PageDocPrefetcher — for a page the theme draws
   * from a plugin by its slug rather than from its blocks (a cookies policy), whose data must not ride on
   * every other page.
   */
  declare pages?: string[];
  /**
   * A theme variable: the entry is fetched for EVERY page of a site that has filled it in, whatever `block`
   * or `pages` say. For data the theme's header and footer show on one kind of site and not on another.
   */
  declare variable?: string;

  /** Whether this site's variables ask for the entry on every page. */
  static onEveryPage(entry: ThemePrefetchApiEntry | null | undefined, theme: Record<string, any>): boolean {
    const name = String(entry?.variable || '').trim();
    return Boolean(name) && Boolean(String(theme?.variables?.[name] ?? '').trim());
  }

  /** Whether the entry waits for the page itself: a block on it, its slug, its record. */
  static perPage(entry: ThemePrefetchApiEntry | null | undefined): boolean {
    return Boolean(entry?.fromPage || entry?.block || Array.isArray(entry?.pages));
  }
}
