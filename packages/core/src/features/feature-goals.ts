import { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';
import { ICapabilityProvider } from '@core/plugin/capabilities/interfaces/capability-provider.interface';
import { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { PluginEventsCapabilities } from '@core/plugin/context/plugin-events-capabilities';
import { PluginsManagerResolver } from '@core/plugin/plugins-manager-resolver';
import { IFeatureGoal } from '@core/features/interfaces/feature-goal.interface';

/**
 * What people do on the site, from whichever extension counts it. One offers its goals with
 * `context.capabilities.provide('feature.goals')`, lists them in its public API — `listFeatureGoals({ days, locale })`
 * answers `{ id, label, visitors, reached }[]`, people
 * and not events — and says when one is reached with
 * `context.features.reached(id, userId)`. The platform knows neither the extension nor what a goal means.
 *
 * Who may be counted is asked by whichever extension shows the consent banner; it says it is there with
 * `context.capabilities.provide('visitor.consent')`.
 */
export class FeatureGoals {
  static readonly CAPABILITY = 'feature.goals';
  static readonly CONSENT_CAPABILITY = 'visitor.consent';
  /** How far back an extension is asked to count: long enough to even out the days of the week. */
  static readonly DAYS = 30;

  constructor(private readonly manager: Pick<IPluginManagerInterface, 'plugins'>) {}

  static idOf(slug: string, goal: string): string {
    return `${slug}:${goal}`;
  }

  /** Whether anything on this site counts goals at all. */
  get areCounted(): boolean {
    return this.providers(FeatureGoals.CAPABILITY).length > 0;
  }

  /** Whether the extension that counts this goal is still here. */
  isCounted(goalId: string): boolean {
    return this.providers(FeatureGoals.CAPABILITY).some((provider) => goalId.startsWith(FeatureGoals.idOf(provider.slug, '')));
  }

  /** Whether a signed-out visitor is ever asked, and so can take part. */
  get visitorsAreAsked(): boolean {
    return this.providers(FeatureGoals.CONSENT_CAPABILITY).length > 0;
  }

  async list(locale: string): Promise<IFeatureGoal[]> {
    const lists = await Promise.all(this.providers(FeatureGoals.CAPABILITY).map(async (provider) => {
      const api = new PluginsManagerResolver(this.manager.plugins, true).resolve(String(provider.namespace ?? ''), provider.slug) as
        { listFeatureGoals?: (ask: { days: number; locale: string }) => Promise<unknown> } | undefined;
      const goals = await api?.listFeatureGoals?.({ days: FeatureGoals.DAYS, locale });
      return (Array.isArray(goals) ? goals : []).filter((goal) => goal?.id && goal.label).map((goal) => {
        const visitors = Math.max(0, Number(goal.visitors) || 0);
        return { id: FeatureGoals.idOf(provider.slug, String(goal.id)), label: String(goal.label), visitors, reached: Math.min(visitors, Math.max(0, Number(goal.reached) || 0)) };
      });
    }));
    return lists.flat();
  }

  private providers(capability: string): ICapabilityProvider[] {
    return PluginEventsCapabilities.forCurrentSite(CapabilityProviderRegistry.providersOf(capability));
  }
}
