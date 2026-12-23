/** One scope's menu as the console draws it: its sections, then Settings and the pages kept under it. */
export interface IConsoleMenuColumn {
  /** The sections, in the order they are drawn. */
  sections: any[];
  /** The Settings entry; null for a person who may not open it. */
  settings: any | null;
  /** Every page kept under Settings: its own entries, the upkeep pages and the settings pages proper. */
  settingsPages: any[];
  /** Every section's pages that are not rows of the menu, for the big search. */
  searchPages: Array<{ page: any; section: any }>;
}
