import { describe, expect, it } from 'vitest';
import { CollectionListControllerBuilder } from '@/components/collection/list/view/collection-list-controller-builder.client';

/**
 * An appearance that draws its own list screen gets where records open and what the person may do by the
 * standard list's own rule, plus the standard list to return for anything it does not draw.
 */
const collection = { slug: 'items', pluginSlug: 'catalog', admin: {} };
const build = (user: any, admin: Record<string, unknown> = {}) =>
  CollectionListControllerBuilder.build({ pluginSlug: 'catalog', slug: 'items', collection: { ...collection, admin }, user, standard: 'standard-list' });

describe('CollectionListControllerBuilder', () => {
  it('names the list, a new record and one record by the route', () => {
    const list = build({ roles: ['admin'] });
    expect([list.listHref, list.newHref, list.recordHref(7)]).toEqual(['/catalog/items', '/catalog/items/new', '/catalog/items/7']);
    expect(list.standard).toBe('standard-list');
  });

  it('offers what the standard list offers: an administrator everything, a role only its grants', () => {
    expect([build({ roles: ['admin'] }).canCreate, build({ roles: ['admin'] }).canUpdate]).toEqual([true, true]);
    const reader = build({ roles: ['reviewer'], permissions: ['catalog:items:read'] });
    expect([reader.canCreate, reader.canUpdate, reader.canDelete]).toEqual([false, false, false]);
  });

  it('keeps a collection\'s own lock on creating and editing its rows', () => {
    const locked = build({ roles: ['admin'] }, { disableCreate: true, disableEdit: true });
    expect([locked.canCreate, locked.canUpdate]).toEqual([false, false]);
  });
});
