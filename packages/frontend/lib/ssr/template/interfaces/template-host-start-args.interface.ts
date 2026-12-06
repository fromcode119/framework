import type { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import type { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';

/** What the pool needs to start one generation's template host. */
export interface ITemplateHostStartArgs {
  generation: ThemeSsrGeneration;
  settings: ThemeRenderSettings;
  frontendDir: string;
  themesDir: string;
  pluginsDir: string;
}
