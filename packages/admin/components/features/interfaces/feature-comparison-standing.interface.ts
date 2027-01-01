import { IFeatureAudienceRecord, IFeatureComparisonSide } from '@fromcode119/core/client';

/** How a feature's comparison stands, as the console shows it. */
export interface IFeatureComparisonStanding {
  goal: string;
  /** False once the extension that counted the goal is gone. */
  isGoalCounted: boolean;
  needed: number;
  people: number;
  /** At the pace so far; null while there is none to go by. */
  daysLeft: number | null;
  startedAt: string;
  /** A `FeatureComparisonVerdict`. */
  verdict: string;
  with: IFeatureComparisonSide;
  without: IFeatureComparisonSide;
  /** Who saw the feature before it started. */
  before: IFeatureAudienceRecord;
}
