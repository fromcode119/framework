import { ThemeRenderSettings, ThemeSsrGeneration } from '@fromcode119/document-plan';

/** What the pool needs to start one generation's template host. */
export interface ITemplateHostStartArgs {
  generation: ThemeSsrGeneration;
  settings: ThemeRenderSettings;
  frontendDir: string;
  themesDir: string;
  pluginsDir: string;
}
