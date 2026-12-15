/** What `<data>/geo/state.json` records: the installed editions and how the last update went. */
export interface IGeoDatabaseState {
  /** The city database's edition, `YYYY-MM`, and when it was installed (ISO). */
  edition: string;
  installedAt: string;
  /** The same for the network database. */
  networkEdition: string;
  networkInstalledAt: string;
  lastCheckedAt: string;
  lastError: string;
}
