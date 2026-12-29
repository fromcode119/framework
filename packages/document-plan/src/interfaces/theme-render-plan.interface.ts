import { IThemeRenderRequest } from './theme-render-request.interface';

/** What the native front needs to draw a page's theme markup itself (`ThemeRenderPlan`). */
export interface IThemeRenderPlan {
  request: IThemeRenderRequest;
  /** The site's `ssr_renderer`: node, compare or native. */
  renderer: string;
  /** `themeOwner`: the site that uploaded the theme, `''` for one of the platform's. `plugins`: the generation's plugins that ship a server bundle, in the order its world loads them. */
  generation: { token: string; signature: string; themeSlug: string; themeOwner: string; plugins: string[] };
  timeoutMs: number;
  /** The heap ceiling of a Node render host (`ssr_render_memory_mb`), for a page the native front has Node draw. */
  memoryMb: number;
}
