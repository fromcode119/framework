import { ApiPathUtils, ConsoleScopeHeaders, IFeatureAudienceRecord, SystemConstants } from '@fromcode119/core/client';
import { AdminApi } from '@/lib/api';
import { IConsoleFeature } from '@/components/features/interfaces/console-feature.interface';
import { IConsoleFeatureGoal } from '@/components/features/interfaces/console-feature-goal.interface';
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

  /** The site's features for the console's search; none for who may not choose who sees them. */
  static async ofSite(): Promise<IConsoleFeature[]> {
    return AdminApi.get(FeaturesApiClient.PATHS.ADMIN_FEATURES, { headers: ConsoleScopeHeaders.site() }).then((answer) => answer.features, () => []);
  }

  static async people(typed: string): Promise<IFeaturePerson[]> {
    const answer = await AdminApi.get(`${FeaturesApiClient.PATHS.ADMIN_FEATURES_PEOPLE}?${new URLSearchParams({ q: typed })}`, { noDedupe: true });
    return answer.people;
  }

  /** The one person a whole name or email is, or null when it is nobody's or more than one person's. */
  static async personNamed(typed: string): Promise<IFeaturePerson | null> {
    const named = (await FeaturesApiClient.people(typed)).filter((person) => [person.name, person.email].some((text) => text.toLowerCase() === typed.toLowerCase()));
    return named.length === 1 ? named[0] : null;
  }

  static async save(id: string, audience: IFeatureAudienceRecord): Promise<IConsoleFeature> {
    return (await AdminApi.put(FeaturesApiClient.path(FeaturesApiClient.PATHS.ADMIN_FEATURE, id), { audience })).feature;
  }

  /** What a comparison can be judged by here. */
  static async goals(): Promise<IConsoleFeatureGoal[]> {
    return (await AdminApi.get(FeaturesApiClient.PATHS.ADMIN_FEATURES_GOALS, { noDedupe: true })).goals;
  }

  static async compare(id: string, goal: string, difference: number): Promise<IConsoleFeature> {
    return (await AdminApi.post(FeaturesApiClient.path(FeaturesApiClient.PATHS.ADMIN_FEATURE_COMPARISON, id), { goal, difference })).feature;
  }

  static async check(id: string, person: string, audience: IFeatureAudienceRecord): Promise<{ open: boolean; reason: string }> {
    return AdminApi.post(FeaturesApiClient.path(FeaturesApiClient.PATHS.ADMIN_FEATURE_CHECK, id), { person, audience });
  }

  static async remove(id: string): Promise<void> {
    await AdminApi.delete(FeaturesApiClient.path(FeaturesApiClient.PATHS.ADMIN_FEATURE, id));
  }
}
