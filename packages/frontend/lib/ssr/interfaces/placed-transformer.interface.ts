/**
 * A content transformer as a generation holds it: the transform of its LAST registration, applied in the
 * place of its FIRST — the browser's map does the same with a name registered twice.
 */
export interface IPlacedTransformer {
  priority: number;
  transform: (content: unknown, currentContent: unknown) => unknown;
  first: { rank: number; sequence: number };
  last: { rank: number; sequence: number };
}
