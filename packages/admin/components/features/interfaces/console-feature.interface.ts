import { IFeatureAudienceRecord } from '@fromcode119/core/client';
import { IFeatureComparisonStanding } from '@/components/features/interfaces/feature-comparison-standing.interface';

/** A feature as the console shows it, with who sees it on this site. */
export interface IConsoleFeature {
  id: string;
  name: string;
  description: string;
  /** The settings tab its choice stands on; '' for the first. */
  settingsTab: string;
  owner: { kind: string; slug: string; name: string };
  audience: IFeatureAudienceRecord;
  /** The choice before this one, when there is one to go back to. */
  previous: IFeatureAudienceRecord | null;
  /** The people chosen last, kept while somebody else sees it. */
  people: readonly string[];
  changedAt: string;
  /** What the site without it and with it are called; '' where the extension names neither. */
  variants: { without: string; with: string };
  /** The comparison that runs for it, when that is who sees it now. */
  comparison: IFeatureComparisonStanding | null;
}
