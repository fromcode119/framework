/** Where a Node render host started by the native front reads from: it has no environment of its own. */
export interface IThemeRenderServeDirs {
  themesDir: string;
  pluginsDir: string;
  /** The storefront app's directory: the host resolves `@fromcode119/react` and its React from here. */
  frontendDir: string;
}
