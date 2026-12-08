/**
 * Told, while a page renders, which registrations the render looked up — so the world can load the
 * plugins that provide them and render the page again (`ThemeWorldPlugins`).
 */
export interface IPluginDemand {
  /** One key of a kind was read (`slot`, `override`, `api`, `translation`, `design`). */
  need(kind: string, key: string): void;
  /** Every key of a kind was read — the registrations were enumerated. */
  needEvery(kind: string): void;
}
