import { FeatureAccessReason } from '@core/features/enums/feature-access-reason.enum';

/** Whether one person sees a feature, and why. */
export interface IFeatureAccessAnswer {
  open: boolean;
  reason: FeatureAccessReason;
}
