import { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';

/** What the native front needs to draw a page's theme markup itself (`ThemeRenderPlan`). */
export interface IThemeRenderPlan {
  request: IThemeRenderRequest;
  /** The site's `ssr_renderer`: node, compare or native. */
  renderer: string;
  generation: { token: string; signature: string; themeSlug: string };
  timeoutMs: number;
  /** Whether the generation's translated program exists (the front finds it by `generation.token`). */
  programReady: boolean;
  /** Parts of the program lyite.js cannot run; a program with any is never served. */
  problems: string[];
}
