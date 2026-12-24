/** What the console does for the assistant's page, handed over with its kit. */
export interface IChatHost {
  /** Opens a page of the site in a new tab, a draft too. */
  openSite: (url: string) => Promise<void>;
  /** A console path as the browser must ask for it. */
  consoleUrl: (path: string) => string;
  /** The name a frame carries for the console to draw only the page itself in it. */
  frameName: string;
  /** What the console calls a collection, in its own language; null for one it does not show. */
  collectionName: (collectionSlug: string) => string | null;
  /** What the console calls a field of a collection's records; null for one it does not show. */
  fieldName: (collectionSlug: string, field: string) => string | null;
  /** What the console calls a setting; null for one it does not show. */
  settingName: (key: string) => string | null;
}
