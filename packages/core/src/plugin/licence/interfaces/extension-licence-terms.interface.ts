/** What a signed licence allows: these extensions, up to these versions, on these addresses. */
export interface IExtensionLicenceTerms {
  /** What the licence was issued for — the seller's own reference, shown so a key can be told from another. */
  reference: string;
  product: string;
  /** The addresses it is good for. One address covers its own `www.`, `admin.` and `api.` too. */
  hosts: string[];
  /** extension slug → the newest version it covers. */
  extensions: Record<string, string>;
}
