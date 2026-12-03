/** A plugin as a site sees it in its own list. */
export interface ISitePluginOffer {
  slug: string;
  name: string;
  description: string;
  version: string;
  /** Whether it is on for THIS site. */
  enabledHere: boolean;
}
