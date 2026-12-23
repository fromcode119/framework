export interface INavItemProps {
  icon?: React.ReactNode;
  label: string;
  href: string;
  active?: boolean;
  onClick?: () => void;
  children?: any[];
  /** More pages of the section (its panel entries), shown under it while it is open. */
  subItems?: any[];
  pluginSlug?: string;
  /** The letter this section answers to after G; printed on the row so the key is never a secret. */
  shortcut?: string;
  isMini?: boolean;
  /** The console mount this row's pages live in, when it may be another than the open page's. */
  mount?: string;
  /** A row whose pages are one plain list under it, with a chevron saying it opens (Settings, Platform). */
  expands?: boolean;
  /** Something behind this row waits for the reader; the words are what a screen reader says for the dot. */
  notice?: string;
  /** Resolved active path (honours secondary-panel sourcePaths). When it matches one of the section's
   * pages, that page is the one marked — so a sub-page like /<plugin>/<child> lights up its true
   * parent, not the closest-prefix sibling. */
  activePathOverride?: string;
}
