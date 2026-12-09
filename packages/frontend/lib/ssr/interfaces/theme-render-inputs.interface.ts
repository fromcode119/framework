import { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';
import { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';

/** One theme render's inputs: the request a render host takes, and what identifies the world that draws it. */
export interface IThemeRenderInputs {
  request: IThemeRenderRequest;
  generation: ThemeSsrGeneration;
  settings: ThemeRenderSettings;
  config: Record<string, unknown>;
}
