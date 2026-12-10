/** Where the native storefront front asks the api for a page's plan, and the headers that authenticate it. */
export interface IStorefrontPlanApi {
  url: string;
  headers: Record<string, string>;
}
