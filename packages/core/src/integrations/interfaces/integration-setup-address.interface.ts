/**
 * An address on the site that the provider's own dashboard must be told about — an OAuth redirect URI,
 * a webhook endpoint. The provider declares the PATH; the admin shows it on the site's storefront
 * address, because that is where the provider will send the browser or the call.
 */
export interface IIntegrationSetupAddress {
  label: string;
  path: string;
  description?: string;
  /**
   * Name of a boolean config field of the provider. While it is on, and the site declares an api host,
   * the address is on that host instead of the storefront's.
   */
  apiHostField?: string;
}
