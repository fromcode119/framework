export interface IMcpToken {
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
  /** The outside app that got this key through the consent page; `null` for a key made by hand. */
  client: { name: string; ref: string } | null;
  /** Who made the key or allowed the app; resolved by the token list. */
  account?: string | null;
}
