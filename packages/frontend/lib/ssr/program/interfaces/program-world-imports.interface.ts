import { IPluginProvisions } from '@/lib/ssr/interfaces/plugin-provisions.interface';

/**
 * The theme's and the active plugins' server bundles of one generation, as the native renderer's program
 * loads them: each a function that imports the bundle, which registers its layouts, slots and overrides as
 * it runs. Written per generation by `ProgramTranslation`.
 */
export interface IProgramWorldImports {
  theme: () => Promise<unknown>;
  plugins: Record<string, { load: () => Promise<unknown> }>;
  /** What each plugin provides, so the world loads a plugin when a page needs it; null loads them all at boot. */
  provisions?: IPluginProvisions | null;
}
