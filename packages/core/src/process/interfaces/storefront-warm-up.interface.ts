/**
 * What the native storefront front needs to warm every site itself before it takes visitors (`FrontendWarmup` is the
 * same pass for a Node server): where the routing map, each site's renderer and a site's public config are read, the
 * headers that authenticate the two internal ones, and the pass's time limits.
 */
export interface IStorefrontWarmUp {
  routingUrl: string;
  renderersUrl: string;
  /** A site's public config; the site is named by `x-forwarded-host`. */
  siteConfigUrl: string;
  headers: Record<string, string>;
  siteTimeoutMs: number;
  budgetMs: number;
  /** How long the api is waited for before the pass gives up reading the sites. */
  apiWaitMs: number;
}
