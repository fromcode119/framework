import { IFeatureComparisonSide } from '@core/features/interfaces/feature-comparison-side.interface';

/** What a comparison counted: the site without the feature, and with it. */
export interface IFeatureComparisonTotals {
  without: IFeatureComparisonSide;
  with: IFeatureComparisonSide;
}
