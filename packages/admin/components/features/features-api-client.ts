import { ApiPathUtils, IFeatureAudienceRecord, SystemConstants } from '@fromcode119/core/client';
import { AdminApi } from '@/lib/api';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IFeaturePerson } from '@/components/features/interfaces/feature-person.interface';
import { IFeaturesOverview } from '@/components/features/interfaces/features-overview.interface';

/** Who sees each feature of the site the console stands in: read, chosen, checked. */
export class FeaturesApiClient {
  private static readonly PATHS = SystemConstants.API_PATH.SYSTEM;

  private static path(template: string, id: string): string {
    return ApiPathUtils.fillPath(template, { id });
  }

  static async overview(): Promise<IFeaturesOverview> {
    return AdminApi.get(FeaturesApiClient.PATHS.ADMIN_FEATURES, { noDedupe: true });
  }

  static async people(typed: string): Promise<IFeaturePerson[]> {
    const answer = await AdminApi.get(`${FeaturesApiClient.PATHS.ADMIN_FEATURES_PEOPLE}?${new URLSearchParams({ q: typed })}`, { noDedupe: true });
    return answer.people;
  }

  static async save(id: string, audience: IFeatureAudienceRecord): Promise<IConsoleFeature> {
    return (await AdminApi.put(FeaturesApiClient.path(FeaturesApiClient.PATHS.ADMIN_FEATURE, id), { audience })).feature;
  }

  static async check(id: string, person: string, audience: IFeatureAudienceRecord): Promise<{ open: boolean; reason: string }> {
    return AdminApi.post(FeaturesApiClient.path(FeaturesApiClient.PATHS.ADMIN_FEATURE_CHECK, id), { person, audience });
  }

  static async remove(id: string): Promise<void> {
    await AdminApi.delete(FeaturesApiClient.path(FeaturesApiClient.PATHS.ADMIN_FEATURE, id));
  }
}
