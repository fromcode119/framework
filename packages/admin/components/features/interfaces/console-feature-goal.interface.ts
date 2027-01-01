/** Something a comparison can be judged by, with what each size of difference would take. */
export interface IConsoleFeatureGoal {
  id: string;
  label: string;
  /** `people` is 0 when nobody reached the goal lately, so what to expect cannot be told. */
  sizes: Array<{ difference: number; people: number; days: number | null }>;
}
