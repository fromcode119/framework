/** What the console does for the assistant's page, handed over with its kit. */
export interface IChatHost {
  /** Opens a page of the site in a new tab, a draft too. */
  openSite: (url: string) => Promise<void>;
  /** A console path as the browser must ask for it. */
  consoleUrl: (path: string) => string;
  /** The name a frame carries for the console to draw only the page itself in it. */
  frameName: string;
}
