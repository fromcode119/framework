/** An audience as it is stored and sent. */
export interface IFeatureAudienceRecord {
  /** A `FeatureAudienceKind` value. */
  kind: string;
  /** Account ids for chosen people, the role's slug, or the group's id; empty otherwise. */
  members: string[];
}
