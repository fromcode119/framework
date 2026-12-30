import { PluginManager, PluginTenantAccess, ThemeManager } from '@fromcode119/core';
import { IAssistantCollectionContext } from '@ai/admin-assistant-runtime/interfaces/assistant-collection-context.interface';
import { Request } from 'express';
import { IRestController } from '@ai/api/interfaces/rest-controller.interface';

export class AssistantCatalogService {
  constructor(
    private manager: PluginManager,
    private themeManager: ThemeManager,
    private restController: IRestController,
    private normalizeText: (value: string) => string,
  ) {}

  private getPluginsByCapability(capability: string): any[] {
    return this.manager.getPlugins().filter((plugin: any) => {
      const capabilities = Array.isArray(plugin?.manifest?.capabilities)
        ? plugin.manifest.capabilities
        : [];
      return capabilities.includes(capability);
    });
  }

  private getCollectionsFromPlugins(pluginSlugs: string[]): IAssistantCollectionContext[] {
    return this.getCollectionsContext().filter(
      (collection) => pluginSlugs.includes(collection.pluginSlug)
    );
  }

  isCollectionAllowed(collection: any): boolean {
    const slug = String(collection?.slug || '').trim().toLowerCase();
    if (!slug) return false;
    if (slug.startsWith('_system_')) return false;
    return this.isKeptHere(collection.pluginSlug);
  }

  /** The api serves many sites, and this one may not run the extension whose collection it is. */
  private isKeptHere(owner: string | undefined): boolean {
    if (!owner || owner === 'system') return true;
    const plugin = this.manager.getPlugins().find((entry) => entry.manifest.slug === owner);
    return Boolean(plugin && PluginTenantAccess.isVisibleForCurrentTenant(plugin));
  }

  getCollectionsContext(): IAssistantCollectionContext[] {
    return this.manager
      .getCollections()
      .filter((collection: any) => this.isCollectionAllowed(collection))
      .map((collection: any) => ({
        slug: collection.slug,
        shortSlug: collection.shortSlug || collection.slug,
        label: (collection as any).label || collection.slug,
        pluginSlug: collection.pluginSlug || 'system',
        raw: collection,
      }));
  }

  /** Several extensions may each keep records of one kind; `owner` says whose are meant. */
  findCollectionBySlug(source: string, owner?: string): IAssistantCollectionContext | null {
    const normalized = String(source || '').trim().toLowerCase();
    const collection = this.manager.getCollections().filter((entry) => this.isCollectionAllowed(entry)).find((entry: any) => {
      const slug = String(entry.slug || '').toLowerCase();
      const shortSlug = String(entry.shortSlug || '').toLowerCase();
      const unprefixedSlug = String(entry.unprefixedSlug || '').toLowerCase();
      if (owner && entry.pluginSlug !== owner) return false;
      return slug === normalized || shortSlug === normalized || unprefixedSlug === normalized;
    });

    if (!collection) return null;
    return {
      slug: collection.slug,
      shortSlug: collection.shortSlug || collection.slug,
      label: (collection as any).label || collection.slug,
      pluginSlug: collection.pluginSlug || 'system',
      raw: collection,
    };
  }

  getPluginSummary(): Array<{ slug: string; name: string; version: string; state: string }> {
    return this.manager.getSortedPlugins(this.manager.getPlugins()).map((plugin: any) => ({
      slug: String(plugin?.manifest?.slug || '').trim(),
      name: String(plugin?.manifest?.name || plugin?.manifest?.slug || '').trim(),
      version: String(plugin?.manifest?.version || '').trim(),
      state: String(plugin?.state || 'unknown').trim(),
    }));
  }

  getThemeSummary(): Array<{ slug: string; name: string; version: string; state: string }> {
    return this.themeManager.getThemes().map((theme: any) => ({
      slug: String(theme?.slug || '').trim(),
      name: String(theme?.name || theme?.slug || '').trim(),
      version: String(theme?.version || '').trim(),
      state: String(theme?.state || 'inactive').trim(),
    }));
  }
}
