import type { ReactNode } from 'react';

/**
 * What an appearance's own list screen is given: which collection this is, where its records open, what
 * this person may do to them, and the standard list itself.
 *
 * The appearance reads the records through the same collections API every list uses, so what a person sees
 * is held to the same server-side permissions. `standard` is the console's own list for this collection,
 * for every collection the appearance does not draw itself: returning it leaves that screen as it was.
 */
export interface ICollectionListController {
  pluginSlug: string;
  /** The collection's slug in the route (`/<pluginSlug>/<slug>`). */
  slug: string;
  /** The collection's admin metadata, as the standard list reads it. */
  collection: Record<string, any>;
  /** The list's own path, and the paths of a new record and of one record. */
  listHref: string;
  newHref: string;
  recordHref: (id: string | number) => string;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  /** The console's standard list of this collection. */
  standard: ReactNode;
}
