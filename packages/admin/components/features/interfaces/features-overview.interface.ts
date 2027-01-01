import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IFeaturePerson } from '@/components/features/interfaces/feature-person.interface';
import { IFeatureRole } from '@/components/features/interfaces/feature-role.interface';
import { IUnusedFeature } from '@/components/features/interfaces/unused-feature.interface';

/** Everything Settings → Who sees what shows, in one answer. */
export interface IFeaturesOverview {
  features: IConsoleFeature[];
  unused: IUnusedFeature[];
  roles: IFeatureRole[];
  groups: Array<{ id: string; label: string }>;
  /** Whether anything here counts goals, and whether signed-out visitors are ever asked to be counted. */
  counted: { goals: boolean; visitors: boolean };
  /** The accounts named by the choices above. */
  people: IFeaturePerson[];
}
