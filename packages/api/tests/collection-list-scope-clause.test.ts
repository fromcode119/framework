import { CollectionListScopeClause } from '@api/services/collection-list-scope-clause';

/**
 * A collection may split its records into lists of their own (`admin.list.views`). The view is chosen
 * by its key, and its condition comes from the collection — never from the query string.
 */
describe('collection list views', () => {
  const collection: any = {
    slug: 'fcp_example_entries',
    fields: [{ name: 'origin', type: 'select' }],
    admin: { list: { views: [
      { key: 'typed', label: 'Entries', except: { origin: 'imported' } },
      { key: 'imported', label: 'Imported entries', only: { origin: ['imported'] } },
      { key: 'broken', label: 'Broken', only: { missing: 'x' } },
    ] } },
  };
  const db: any = {
    inArray: vi.fn((c, v) => ({ in: [c, v] })), isNull: vi.fn((c) => ({ isNull: c })),
    or: vi.fn((...a) => ({ or: a })), and: vi.fn((...a) => ({ and: a })),
  };
  const table = { origin: 'col' };

  it('keeps every record whose field is not one of the excluded values, an empty one included', () => {
    const clause: any = CollectionListScopeClause.build(db, collection, table, 'typed');
    expect(clause.or[0]).toEqual({ isNull: 'col' });
    expect(clause.or).toHaveLength(2);
  });

  it('keeps only the named values', () => {
    expect(CollectionListScopeClause.build(db, collection, table, 'imported')).toEqual({ in: ['col', ['imported']] });
  });

  it('adds nothing for no view or one the collection does not declare', () => {
    expect(CollectionListScopeClause.build(db, collection, table, undefined)).toBeUndefined();
    expect(CollectionListScopeClause.build(db, collection, table, 'all-of-it')).toBeUndefined();
  });

  it('a view on a field the table lacks matches nothing rather than everything', () => {
    expect(JSON.stringify(CollectionListScopeClause.build(db, collection, table, 'broken'))).toContain('1 = 0');
  });
});
