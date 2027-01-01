/** A group of people an extension answers for. */
export interface IFeatureGroup {
  /** `<extension>:<group>`, what a rule stores. */
  id: string;
  label: string;
  labels: Record<string, string>;
}
