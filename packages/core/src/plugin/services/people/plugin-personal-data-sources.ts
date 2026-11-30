import type { ILoadedPlugin } from '@core/interfaces/loaded-plugin.interface';
import type { IPluginManagerInterface } from '@core/plugin/context/interfaces/plugin-manager-interface.interface';
import { PluginsManagerResolver } from '@core/plugin/plugins-manager-resolver';
import { PersonalDataRegistry } from '@core/plugin/services/people/personal-data-registry';
import type { IPersonalDataSourceDescriptor } from '@core/plugin/services/interfaces/personal-data-source-descriptor.interface';

/**
 * One plugin's say over the personal-data registry: its OWN datasets, and nobody else's. A plugin that
 * could name another could withdraw that one's datasets (so an erasure skips them), point them at its
 * own methods, or lift the withholding of its handlers from peers.
 */
export class PluginPersonalDataSources {
  constructor(private readonly plugin: ILoadedPlugin, private readonly manager: IPluginManagerInterface) {}

  /**
   * Data only — the methods are named, never passed, so the descriptor survives the channel to an
   * isolated guest. The callback is built HERE, from the plugin manager's own API resolver, so the
   * framework reaches the plugin directly instead of hopping through `context.plugins.namespace`. That
   * hop is what required a `plugins:interact` capability and failed silently for any plugin that had
   * not declared one.
   */
  register(descriptor: IPersonalDataSourceDescriptor): boolean {
    if (!this.isOwn(descriptor?.pluginSlug)) return false;
    const own = {
      ...descriptor,
      pluginSlug: this.plugin.manifest.slug,
      namespace: this.plugin.manifest.namespace || descriptor.namespace,
    };
    const call = async (method: string, args: Record<string, unknown>): Promise<any> => {
      const api: any = new PluginsManagerResolver(this.manager.plugins as any).resolve(own.namespace, own.pluginSlug);
      // Two different failures, and they send an operator to different places: a plugin that is not
      // reachable (inactive, or not enabled for this site) is a CONFIGURATION answer, while one that is
      // reachable but missing the method is a CODE answer. Reported as one message they are
      // indistinguishable — "does not expose exportPersonalData" reads as a missing method even when
      // the plugin is simply switched off for this site.
      if (!api) {
        throw new Error(`${own.pluginSlug} is not reachable (inactive, or not enabled for this site), so ${own.key} was not searched`);
      }
      if (typeof api[method] !== 'function') throw new Error(`${own.pluginSlug} does not expose ${method}`);
      return api[method](args);
    };

    return PersonalDataRegistry.register(own, {
      exportSubject: async (subject: unknown) => {
        const rows = await call(own.methods.export, { key: own.key, subject });
        return Array.isArray(rows) ? rows : [];
      },
      eraseSubject: (subject: unknown, strategy: string) => call(own.methods.erase, { key: own.key, subject, strategy }),
    });
  }

  unregister(pluginSlug: string): void {
    if (this.isOwn(pluginSlug)) PersonalDataRegistry.unregisterByPlugin(this.plugin.manifest.slug);
  }

  /** Refused out loud: a dataset that silently never registered is one no erasure reaches. */
  private isOwn(pluginSlug: unknown): boolean {
    const own = String(this.plugin.manifest.slug).trim().toLowerCase();
    if (String(pluginSlug ?? '').trim().toLowerCase() === own) return true;
    console.warn(`[personal-data] "${own}" may declare only its own datasets; "${String(pluginSlug)}" was refused.`);
    return false;
  }
}
