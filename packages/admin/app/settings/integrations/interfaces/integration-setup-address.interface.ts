/** A site address the provider must be told about; the path is shown on the site's storefront address. */
export interface IIntegrationSetupAddress {
  label: string;
  path: string;
  description?: string;
  /** While this boolean config field is on, the address is on the site's api host, when it has one. */
  apiHostField?: string;
}
