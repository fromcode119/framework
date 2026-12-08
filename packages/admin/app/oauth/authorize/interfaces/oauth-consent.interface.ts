/** What the authorization server says about one request, for the consent page to state. */
export interface IOAuthConsent {
  client: { name: string; verified: boolean; returnHost: string };
  /** The site the key would be bound to; `null` when the session is in no site. */
  site: { id: string; host: string } | null;
  account: string;
  /** Each area the app asks for, and how many of its actions THIS account may use (`usable` of `total`). */
  scopes: Array<{ scope: string; extension: string; whole: boolean; usable: number; total: number }>;
}
