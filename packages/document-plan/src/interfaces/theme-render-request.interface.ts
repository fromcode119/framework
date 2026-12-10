import { IPluginProvisions } from './plugin-provisions.interface';

/** One page render, as sent to a theme render host. Everything the in-process renderer used to read itself. */
export interface IThemeRenderRequest {
  content: unknown;
  locale: string;
  contentClassName: string;
  contentStyle: Record<string, string> | null;
  notFoundPath?: string;
  /** The raw request path and origin — what `window.location` will say in the browser (`RenderLocationUtils`). */
  requestPath: string;
  requestOrigin: string;
  /** The request's query string (`?a=1`, or empty) — `window.location.search` (`RenderLocationUtils.search`). */
  requestSearch?: string;
  /** The per-request `/system/frontend` payload (menus, settings, plugins, active theme). */
  config: Record<string, unknown>;
  serverTranslations: Record<string, unknown>;
  /** Both prefetch passes merged — the theme's page-agnostic entries and the page-scoped ones. */
  prefetched: Record<string, unknown>;
  /**
   * What each plugin of the generation provides, for a native program translated without that index: the native
   * front measured it and sends it with every render, and the program's world reads it when it boots.
   */
  provisions?: IPluginProvisions | null;
}
