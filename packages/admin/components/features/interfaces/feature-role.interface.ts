/** A role of the site, with who has it. */
export interface IFeatureRole {
  slug: string;
  name: string;
  users: number;
  /** The first few of its people. */
  names: string[];
}
