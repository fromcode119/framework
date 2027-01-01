/** Something people do on the site that an extension counts, so that a comparison can be judged by it. */
export interface IFeatureGoal {
  /** `<extension>:<goal>`, what a comparison stores. */
  id: string;
  label: string;
  /** Over the last `FeatureGoals.DAYS` days: the people who may be counted, and how many of them reached the goal. */
  visitors: number;
  reached: number;
}
