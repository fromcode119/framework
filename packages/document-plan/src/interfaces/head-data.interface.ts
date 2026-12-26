/**
 * The framework-owned head-data contract: what a head-data provider plugin (manifest
 * `ui.headDataPath`) returns for a resolved URL. Web-standard head vocabulary only —
 * title/description, canonical, robots, Open Graph, Twitter card.
 */
export interface IHeadData {
  title: string;
  description: string;
  canonical: string;
  robots: string;
  /** The same page on other sites (`hreflang` code to absolute address), such as one site per country; absent when there are none. */
  alternates?: Record<string, string>;
  siteName: string;
  siteUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  twitterCard: string;
  twitterHandle: string;
  /** Comma-separated `<meta name="keywords">` words; empty or absent adds no tag. */
  keywords?: string;
  /** The site-ownership check codes a search engine asks for; empty or absent adds no tag. */
  googleVerification?: string;
  bingVerification?: string;
  /** A social app id (`fb:app_id`); empty or absent adds no tag. */
  facebookAppId?: string;
  /** False when the site does not want Twitter cards; absent means it does. */
  twitterCardsEnabled?: boolean;
  /** The page's Open Graph type (`og:type`) when the provider states one; absent means a website. */
  ogType?: string;
  // Only `title` is validated at the provider-response boundary (`headDataCache`); `schema` comes
  // straight off the plugin's JSON response, so each entry is checked before use, not trusted here.
  /**
   * True when the site answers a client that asks for `text/markdown` (an AI agent reading the site) with the page as
   * Markdown: the same content as the page, without its markup. Absent or false: every client gets the page.
   */
  markdownAlternate?: boolean;
  /**
   * User-agent tokens (`ClaudeBot`, `PerplexityBot`) whose requests get the page as Markdown without asking for it, when
   * `markdownAlternate` is on. Matched as a word in the request's `User-Agent`, case ignored. Empty or absent: only a
   * client that asks for `text/markdown` gets it.
   */
  markdownUserAgents?: string[];
  /** JSON-LD payloads (each one standalone JSON) rendered as ld+json scripts in the page body. */
  schema?: unknown[];
}
