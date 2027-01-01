import { ICollection } from '@core/collections/interfaces/collection.interface';
import { ICollectionInput } from '@core/collections/interfaces/collection-input.interface';
import { ICollectionPublicContentSource } from '@core/collections/interfaces/collection-public-content-source.interface';
import { ICollectionPublicPage } from '@core/collections/interfaces/collection-public-page.interface';

/**
 * The `context.collections` surface of {@link PluginContext}.
 *
 * Extracted from an anonymous inline object type: a plugin-facing CONTRACT deserves a name it can be
 * referenced by, and 25 of these inline in one class put the file at 366 lines.
 */
export interface IPluginContextCollections {
  register(collection: ICollectionInput): void;
  extend(targetPlugin: string, targetCollection: string, extensions: Partial<ICollection>): void;
  /**
   * Every registered collection that declares `publicContent`, with the owner's namespace and methods —
   * how a sitemap or search plugin finds public records without naming the plugins that hold them.
   */
  publicContent(): Promise<ICollectionPublicContentSource[]>;
  /**
   * The pages those declarations stand for: title, address and kind of everything a visitor can open —
   * for choosing where a link leads. Needs no right to call other plugins.
   */
  publicPages(): Promise<ICollectionPublicPage[]>;
  /**
   * Add these fields to EVERY collection that declares `publicContent`, now and as later ones register
   * — the same merge as `extend`, for a plugin that serves all public content rather than one owner's.
   */
  extendPublicContent(extensions: Pick<ICollection, 'fields'>): void;
  /**
   * Update one record of THIS plugin's own collection through the SAME path an admin save takes —
   * access policy, validation and collection lifecycle hooks included. This is the canonical write
   * for anything that must have side effects (licence minting, ledger writes, search indexing) — `context.db.update` is a
   * raw write that fires none of them. `options.user` is the acting user (e.g. the MCP caller).
   */
  /**
   * Create one record in THIS plugin's own collection through the same path an admin create takes —
   * access policy, validation, collection lifecycle hooks and the first version snapshot included.
   * Resolves to the created record as the REST API returns it.
   */
  create(collectionSlug: string, data: Record<string, unknown>, options?: { user?: unknown }): Promise<unknown>;
  update(collectionSlug: string, id: number | string, data: Record<string, unknown>, options?: { user?: unknown }): Promise<unknown>;
}
