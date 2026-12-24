import { CollectionPublicPage, CoreServices, PluginConfigValueService, SystemConstants } from '@fromcode119/core';
import { IAdminAssistantRuntimeOptions } from '@ai/admin-assistant-runtime/interfaces/admin-assistant-runtime-options.interface';
import { IControllerDeps } from '@ai/api/helpers/interfaces/controller-deps.interface';

/** Where a record stands on the site: the address the console's own "open on site" uses, below the site's host. */
export class RecordSitePath {
  private static readonly ANY_HOST = 'http://site.invalid';

  /** Nothing for a record of a collection that has no public pages, or that this person may not read. */
  static async of(
    deps: Pick<IControllerDeps, 'db' | 'manager'>, options: IAdminAssistantRuntimeOptions, collectionSlug: string, id: string,
  ): Promise<string | null> {
    const collection = options.findCollectionBySlug(collectionSlug);
    if (!collection || !CollectionPublicPage.isServed(collection.raw)) return null;
    const record = await options.resolveContent?.(collection, { id }, {});
    if (!record) return null;
    const structure = await deps.db.findOne(SystemConstants.TABLE.META, { key: SystemConstants.META_KEY.PERMALINK_STRUCTURE });
    const address = CoreServices.getInstance().collection.generatePreviewUrl(RecordSitePath.ANY_HOST, record, collection.raw, {
      permalinkStructure: String(structure?.value || '') || undefined,
      prefix: CollectionPublicPage.prefixOf(collection.raw, await RecordSitePath.settingsOf(deps, collection.pluginSlug)),
    });
    return new URL(address).pathname;
  }

  private static async settingsOf(deps: Pick<IControllerDeps, 'db' | 'manager'>, pluginSlug: string): Promise<Record<string, any>> {
    const stored = await deps.db.findOne(SystemConstants.TABLE.PLUGIN_SETTINGS, { plugin_slug: pluginSlug });
    const declared: Array<{ name: string; defaultValue?: unknown }> = deps.manager.getPluginSettings(pluginSlug)?.fields ?? [];
    const defaults = Object.fromEntries(declared.filter((field) => field.defaultValue !== undefined).map((field) => [field.name, field.defaultValue]));
    return { ...defaults, ...PluginConfigValueService.getSettings(stored?.settings) };
  }
}
