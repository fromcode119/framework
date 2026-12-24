import { ICollection, CollectionIdentityService, CollectionPublicPage } from '@fromcode119/core/client';

/**
 * Resolves the collection-specific prefix from settings.
 */
export class AdminCollectionUtils {
  /** The route prefix that reaches any collection by slug, whatever plugin owns it. */
  static readonly GLOBAL_ROUTE = 'collections';

  private static readonly collectionIdentityService = new CollectionIdentityService();

  /** Whether this collection's records have a public page the operator can be shown a link to. */
  static supportsPreview(collection?: ICollection | null): boolean {
    return CollectionPublicPage.isServed(collection);
  }

  static getCollectionPrefix(collection: ICollection, pluginSettings?: Record<string, any>): string {
    return CollectionPublicPage.prefixOf(collection, pluginSettings);
  }

  static generatePreviewUrl(
    frontendUrl: string,
    record: any,
    collection: ICollection,
    permalinkStructure?: string,
    pluginSettings?: Record<string, any>
  ): string {
    if (!record || !frontendUrl) return '#';
    const cleanBaseUrl = frontendUrl.replace(/\/$/, '');
    const prefix = AdminCollectionUtils.getCollectionPrefix(collection, pluginSettings);

    if (record.customPermalink) {
      const raw = String(record.customPermalink || '').trim();
      const isAbsolute = raw.startsWith('/');
      let path = raw.replace(/^\/+/, '');
      if (!isAbsolute && prefix && !path.startsWith(prefix + '/')) {
        path = `${prefix}/${path}`.replace(/\/+/g, '/');
      }
      return `${cleanBaseUrl}/${path.startsWith('/') ? path.substring(1) : path}?preview=1`;
    }

    const idValue = record.id || 'new';
    const pathValue = record.slug || idValue;
    const structure = permalinkStructure || '/:slug';
    const now = new Date(record.createdAt || Date.now());
    const replacements: Record<string, string> = {
      ':year': now.getFullYear().toString(),
      ':month': (now.getMonth() + 1).toString().padStart(2, '0'),
      ':day': now.getDate().toString().padStart(2, '0'),
      ':id': String(idValue),
      ':slug': String(pathValue),
    };

    let path = structure;
    Object.entries(replacements).forEach(([key, val]) => { path = path.replace(key, val); });
    path = path.replace(/\/+/g, '/');
    if (!path.startsWith('/')) path = '/' + path;
    if (prefix) path = `/${prefix}${path}`;

    return `${cleanBaseUrl}${path}?preview=1`;
  }

  /**
   * Where a record opened through the global `/collections/<slug>` form belongs: its owning plugin's
   * own route (`/finance/transactions`). Every link the list and edit pages build — the back-link,
   * the after-save and after-delete redirects — is `/<pluginSlug>/<slug>`, and nothing serves a
   * `/collections` list, so a page reached through the global form linked back to "Module Not Found"
   * and skipped the plugin's own detail page. `null` when the address is not the global form, or
   * the collection has no owning plugin to send it to.
   */
  static ownerRoute(collections: ICollection[], pluginSlug: string, slug: string): string | null {
    if (String(pluginSlug || '').toLowerCase() !== AdminCollectionUtils.GLOBAL_ROUTE) return null;
    const collection = AdminCollectionUtils.resolveCollection(collections, pluginSlug, slug) as any;
    const owner = String(collection?.pluginSlug || '').trim();
    if (!owner || owner === 'system') return null;
    return `/${owner}/${String(collection.shortSlug || collection.slug)}`;
  }

  static resolveCollection(collections: ICollection[], pluginSlug: string, slug: string): ICollection | undefined {
    const normPluginSlug = String(pluginSlug || 'system').toLowerCase();
    const isGlobalCollectionRoute = normPluginSlug === AdminCollectionUtils.GLOBAL_ROUTE;
    const requestedPluginSlug = isGlobalCollectionRoute ? undefined : normPluginSlug;
    const resolvedSlug = AdminCollectionUtils.collectionIdentityService.resolveRegisteredSlug(slug, collections as any, requestedPluginSlug);
    const normalizedResolvedSlug = String(resolvedSlug || '').toLowerCase();

    return collections.find((collection) => {
      if (String(collection.slug || '').toLowerCase() !== normalizedResolvedSlug) {
        return false;
      }

      if (isGlobalCollectionRoute) {
        return true;
      }

      return String((collection as any).pluginSlug || 'system').toLowerCase() === normPluginSlug;
    });
  }
}
