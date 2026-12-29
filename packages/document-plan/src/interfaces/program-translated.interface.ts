/** How a run of the translator ended (`ProgramTranslator`). */
export interface IProgramTranslated {
  /** The translator's exit code; null when it did not run to its end. */
  code: number | null;
  /** What it printed: its summary and its lists of what it could not translate. */
  printed: string;
  /** What it said on its error stream, or why it did not run to its end. */
  said: string;
  /** Why the program has no index; empty when it has one. */
  unindexed: string;
}
