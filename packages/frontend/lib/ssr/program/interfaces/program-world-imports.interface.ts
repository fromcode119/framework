/**
 * The theme's and the active plugins' server bundles of one generation, as the native renderer's program
 * loads them: each a function that imports the bundle, which registers its layouts, slots and overrides as
 * it runs. Written per generation by `ProgramTranslation`.
 */
export interface IProgramWorldImports {
  theme: () => Promise<unknown>;
  plugins: Record<string, { load: () => Promise<unknown> }>;
}
