/** What the authorization server says about one request, for the consent page to state. */
export interface IOAuthConsent {
  client: { name: string; verified: boolean; returnHost: string };
  /** The site the key would be bound to; `null` when the session is in no site. */
  site: { id: string; host: string } | null;
  account: string;
  scopes: Array<{ scope: string; extension: string; whole: boolean }>;
}
