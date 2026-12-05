import type { ICollectionListScope } from '@core/collections/interfaces/collection-list-scope.interface';

/** Reads a collection's list views (`admin.list.views`) the same way for the api and the admin. */
export class CollectionListScopes {
  /** The query parameter that names the open view. */
  static readonly QUERY_PARAM = 'view';

  static all(collection: unknown): ICollectionListScope[] {
    const views = (collection as { admin?: { list?: { views?: unknown } } } | null)?.admin?.list?.views;
    return Array.isArray(views) ? views.filter((view) => Boolean(view?.key)) : [];
  }

  /** The view a key names, or null for a key the collection does not declare. */
  static find(collection: unknown, key: unknown): ICollectionListScope | null {
    const wanted = String(key ?? '').trim();
    return wanted ? CollectionListScopes.all(collection).find((view) => view.key === wanted) ?? null : null;
  }

  /** The view the admin list shows: the one the address names, else the first; null when none is declared. */
  static opened(collection: unknown, key: unknown): ICollectionListScope | null {
    return CollectionListScopes.find(collection, key) ?? CollectionListScopes.all(collection)[0] ?? null;
  }

  /** The fields a view decides, so the list does not offer a filter that could only contradict it. */
  static fixedFields(view: ICollectionListScope | null): string[] {
    return view ? [...Object.keys(view.only ?? {}), ...Object.keys(view.except ?? {})] : [];
  }

  /** A view's value for a field as a list. */
  static values(value: string | readonly string[] | undefined): string[] {
    if (value === undefined || value === null) return [];
    return (Array.isArray(value) ? value : [value]).map((entry) => String(entry));
  }
}
