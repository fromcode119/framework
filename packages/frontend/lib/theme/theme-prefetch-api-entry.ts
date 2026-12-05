import { RuntimeConstants } from '@fromcode119/core/client';
import type { IThemeLcpConfig } from '@/lib/theme/interfaces/theme-lcp-config.interface';
import type { ThemePrefetchFromPageConfig } from '@/lib/theme/theme-prefetch-from-page-config';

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
}
