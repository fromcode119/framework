import { IThemeRenderInputs } from '../../interfaces/theme-render-inputs.interface';
import { IThemeRenderPlan } from '../../interfaces/theme-render-plan.interface';
import { ProgramRenderMode } from './program/program-render-mode';

/**
 * A theme render's inputs as the plan carries them to the native front: the request a render host takes and which world
 * draws it. Translating the program is Node's business for now (it needs the theme's bundles); whether a translation
 * left one the front may run is the front's to see, under its own directory by the generation's token, never a path —
 * so the plan says nothing about it and can be made where no program lives.
 */
export class ThemeRenderPlan {
  static of(inputs: IThemeRenderInputs): IThemeRenderPlan {
    const { generation, settings, config, request } = inputs;
    return {
      request,
      renderer: ProgramRenderMode.of(config),
      generation: { token: generation.token, signature: generation.signature, themeSlug: generation.themeSlug },
      timeoutMs: settings.timeoutMs,
    };
  }
}
