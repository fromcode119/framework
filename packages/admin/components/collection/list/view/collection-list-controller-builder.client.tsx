import type { ReactNode } from 'react';
import { CollectionAccess } from '@/lib/collection-access';
import type { ICollectionListController } from '@/lib/appearance/interfaces/collection-list-controller.interface';

/**
 * Projects a list route onto the narrow {@link ICollectionListController} an appearance's own list screen
 * receives. What the person may do is the standard list's own rule (`CollectionAccess.forList`), so an
 * appearance cannot offer more than the console would.
 */
export class CollectionListControllerBuilder {
  static build(input: { pluginSlug: string; slug: string; collection: Record<string, any>; user: any; standard: ReactNode }): ICollectionListController {
    const listHref = `/${input.pluginSlug}/${input.slug}`;
    const access = CollectionAccess.forList(input.user, input.collection);
    return {
      pluginSlug: input.pluginSlug,
      slug: input.slug,
      collection: input.collection,
      listHref,
      newHref: `${listHref}/new`,
      recordHref: (id) => `${listHref}/${encodeURIComponent(String(id))}`,
      canCreate: access.canCreate,
      canUpdate: access.canUpdate,
      canDelete: access.canDelete,
      standard: input.standard,
    };
  }
}
