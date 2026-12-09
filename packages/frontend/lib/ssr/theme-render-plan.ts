import { IThemeRenderInputs } from '@/lib/ssr/interfaces/theme-render-inputs.interface';
import { IThemeRenderPlan } from '@/lib/ssr/interfaces/theme-render-plan.interface';
import { ProgramRenderMode } from '@/lib/ssr/program/program-render-mode';
import { ProgramTranslation } from '@/lib/ssr/program/program-translation';

/**
 * A theme render's inputs as the plan carries them to the native front: the request a render host takes, which world
 * draws it, and the program that world runs when a translation already left one. The program is Node's business for
 * now (translating it needs the theme's bundles), so the front only ever runs one that exists, and never asks for one.
 * The program is named by the generation's token, never by a path: the front looks under its own directory.
 */
export class ThemeRenderPlan {
  static of(inputs: IThemeRenderInputs): IThemeRenderPlan {
    const { generation, settings, config, request } = inputs;
    return {
      request,
      renderer: ProgramRenderMode.of(config),
      generation: { token: generation.token, signature: generation.signature, themeSlug: generation.themeSlug },
      timeoutMs: settings.timeoutMs,
      programReady: ProgramTranslation.keptProgram(generation) !== null,
      problems: ProgramTranslation.problemsOf(generation) ?? [],
    };
  }
}
