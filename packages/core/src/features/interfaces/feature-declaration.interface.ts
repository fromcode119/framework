/**
 * One feature an extension offers, as its own manifest declares it (`features`). Who sees it is decided per
 * site in Settings → Who sees what, and never by the extension.
 *
 * Whatever belongs to the feature only names it: a route (`{ access, feature }`), a storefront component
 * (`static feature = '<key>'`), a default page (`feature`), and the content blocks listed in `blocks`.
 */
export interface IFeatureDeclaration {
  /** Lowercase letters, digits and dashes; unique within the extension and never renamed. */
  key: string;
  /** What people call it: text, or text per language. */
  name: string | Record<string, string>;
  /** One sentence saying what a visitor gets. */
  description?: string | Record<string, string>;
  /** Who sees it on a site where nobody has chosen yet: `nobody` or `everyone`. Everyone when left out. */
  starts?: string;
  /** The tab of the extension's settings its choice stands on, by the tab's id. The first one when left out. */
  settingsTab?: string;
  /**
   * What the site is called without it and with it, where a comparison names both: `{ without: 'Today\'s page',
   * with: 'The new page' }`, each text or text per language. Left out, the console says "without it" and "with it".
   */
  variants?: { without: string | Record<string, string>; with: string | Record<string, string> };
  /** Content block types that belong to it: left out of a page for whoever does not see the feature. */
  blocks?: string[];
}
