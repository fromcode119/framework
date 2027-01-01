/** An audience as it is stored and sent. */
export interface IFeatureAudienceRecord {
  /** A `FeatureAudienceKind` value. */
  kind: string;
  /** Account ids for chosen people; the role's slug, the group's id, the share's percent or the comparison's id; empty otherwise. */
  members: string[];
}
