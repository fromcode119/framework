import { SitePublicAddress } from '@fromcode119/core';

/** The site a request was for, when it came in under a path of another site's address. */
export interface IShownSite {
  address: SitePublicAddress;
  /** The site's own host, with the port of the request when it had one. */
  siteHost: string;
  /** The host the visitor sees, with its port. */
  publicHost: string;
}
