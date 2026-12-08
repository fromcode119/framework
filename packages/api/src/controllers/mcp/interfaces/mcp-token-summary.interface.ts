export interface IMcpTokenSummary {
  tokenId: string;
  label: string;
  scopes: string[];
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  /** The site this token acts on; `null` = every site (platform token, names its site per request). */
  site: string | null;
  /** Issued before tokens recorded a site; bound to the site whose admin issued it. */
  legacy: boolean;
  /** The outside app that obtained this key through the consent page; `null` for a key made by hand. */
  client: { name: string; ref: string } | null;
  /** The account that made the key or allowed the app; its email is `account` where the list resolves it. */
  userId: number | null;
  account?: string | null;
}
