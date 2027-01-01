import { IFeatureAudienceRecord } from '@fromcode119/core/client';

/** A kept choice whose feature nothing on the site declares any more. */
export interface IUnusedFeature {
  id: string;
  name: string;
  owner: string;
  audience: IFeatureAudienceRecord;
  changedAt: string;
}
