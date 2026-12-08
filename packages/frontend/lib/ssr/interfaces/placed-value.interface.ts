/** A registration with its place in a generation's load order (see `ThemeServerRegistryState`). */
export interface IPlacedValue<T> {
  value: T;
  /** The registering bundle: 0 the theme, then each plugin by its place in the generation's plugin order. */
  rank: number;
  sequence: number;
}
