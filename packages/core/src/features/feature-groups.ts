import { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';
import { ICapabilityProvider } from '@core/plugin/capabilities/interfaces/capability-provider.interface';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { PluginEventsCapabilities } from '@core/plugin/context/plugin-events-capabilities';
import { PluginsManagerResolver } from '@core/plugin/plugins-manager-resolver';
import { IFeatureGroup } from '@core/features/interfaces/feature-group.interface';

/**
 * Groups of people that extensions answer for. An extension offers one with
 * `context.capabilities.provide('audience.group', { id, label })` and answers for it in its public API:
 * `isInAudienceGroup({ group, userId })`. The platform knows neither the extension nor what the group means.
 */
export class FeatureGroups {
  static readonly CAPABILITY = 'audience.group';

  constructor(private readonly manager: Pick<IPluginManagerInterface, 'plugins'>) {}

  list(): IFeatureGroup[] {
    return this.providers().map((provider) => ({
      id: FeatureGroups.idOf(provider),
      label: provider.label || String(provider.id),
      labels: provider.labels ?? {},
    }));
  }

  /** `null` when nothing running on this site answers for the group. Only a plain `true` is a yes. */
  async includes(groupId: string, userId: string): Promise<boolean | null> {
    const provider = this.providers().find((entry) => FeatureGroups.idOf(entry) === groupId);
    if (!provider) return null;
    const api = new PluginsManagerResolver(this.manager.plugins, true).resolve(String(provider.namespace ?? ''), provider.slug) as
      { isInAudienceGroup?: (ask: { group: string; userId: string }) => Promise<unknown> } | undefined;
    if (!api?.isInAudienceGroup) return null;
    return (await api.isInAudienceGroup({ group: String(provider.id), userId })) === true;
  }

  private providers(): ICapabilityProvider[] {
    return PluginEventsCapabilities.forCurrentSite(CapabilityProviderRegistry.providersOf(FeatureGroups.CAPABILITY)).filter((provider) => Boolean(provider.id));
  }

  private static idOf(provider: ICapabilityProvider): string {
    return `${provider.slug}:${provider.id}`;
  }
}
