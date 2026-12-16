/**
 * What one plugin's storefront server bundle registers, by the keys a render looks registrations up by.
 * Written by loading the bundle once in a short-lived process (`ThemeWorldBuilder.probe`).
 */
export interface IPluginProvision {
  /**
   * Loaded with the world, before any page: the bundle changes every page (a content transformer, a
   * framework-wide registration such as an image optimizer), or it could not be read.
   */
  boot: boolean;
  slots: string[];
  overrides: string[];
  /** Plugin API clients, `namespace:slug`. */
  apis: string[];
  /** Top-level keys of the copy it registers, in any language. */
  translations: string[];
  /** Default page designs, `kind:target`. */
  designs: string[];
}
