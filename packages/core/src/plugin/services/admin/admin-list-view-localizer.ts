import { ICollectionListView } from '@core/collections/interfaces/collection-list-view.interface';

/**
 * A collection list's views (`admin.list.views`) in the reader's language: each view's title and line
 * under it, under `admin.collections.<collection>.views.<key>.label | description`;
 * and its linked columns, under `list.linked.<name>.label`.
 */
export class AdminListViewLocalizer {
  static localize(list: ICollectionListView | undefined, text: (key: string, value: string | undefined) => string | undefined): { list?: ICollectionListView } {
    if (!list?.views?.length && !list?.linked?.length) return {};
    return {
      list: {
        ...list,
        ...(list.views ? {
          views: list.views.map((view) => ({
            ...view,
            label: text(`views.${view.key}.label`, view.label) || view.label,
            ...(view.description ? { description: text(`views.${view.key}.description`, view.description) } : {}),
          })),
        } : {}),
        ...(list.linked ? {
          linked: list.linked.map((column) => ({ ...column, label: text(`list.linked.${column.name}.label`, column.label) || column.label })),
        } : {}),
      },
    };
  }
}
