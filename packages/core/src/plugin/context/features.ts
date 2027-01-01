import { Feature } from '@core/features/feature';
import { FeatureAccess } from '@core/features/feature-access';
import { FeatureAudience } from '@core/features/feature-audience';
import { FeatureComparisonStore } from '@core/features/feature-comparison-store';
import { FeatureGoals } from '@core/features/feature-goals';
import { FeaturePerson } from '@core/features/feature-person';
import { FeatureOwnerKind } from '@core/features/enums/feature-owner-kind.enum';
import { IFeatureAudienceRecord } from '@core/features/interfaces/feature-audience-record.interface';
import { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import { IPluginContextFeatures } from '@core/plugin/interfaces/plugin-context-features.interface';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';

/** `context.features`: a plugin reaches only the features its own manifest declares. */
export class FeaturesContextProxy {
  static createFeaturesProxy(plugin: ILoadedPlugin, manager: IPluginManagerInterface): IPluginContextFeatures {
    const access = new FeatureAccess(manager);
    const comparisons = new FeatureComparisonStore(manager.db);
    // Read per call: an update without a restart keeps this context and gives the plugin a new manifest.
    const own = (key: string): Feature => {
      const { slug, name, features } = plugin.manifest;
      const id = Feature.idOf(FeatureOwnerKind.PLUGIN, slug, String(key ?? '').trim());
      const feature = Feature.declaredBy(FeatureOwnerKind.PLUGIN, slug, name, features).find((entry) => entry.id === id);
      if (!feature) throw new Error(`Plugin "${slug}" does not declare a feature "${key}" in its manifest.`);
      return feature;
    };
    return {
      async isOpen(key: string, userId: number | string | null = null): Promise<boolean> {
        return access.isOpen(own(key).id, userId);
      },
      async reached(goal: string, userId: number | string | null = null): Promise<void> {
        await comparisons.reached(FeatureGoals.idOf(plugin.manifest.slug, String(goal ?? '').trim()), FeaturePerson.candidates(userId));
      },
      async startWith(key: string, audience: IFeatureAudienceRecord): Promise<boolean> {
        const feature = own(key);
        if (await access.rules.current(feature.id)) return false;
        const start = FeatureAudience.from(audience);
        // An unfinished choice (chosen people, none of them) let nobody in, and still does.
        await access.rules.save(feature, start.isComplete ? start : FeatureAudience.NOBODY);
        return true;
      },
    };
  }
}
