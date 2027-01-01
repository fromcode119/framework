import { AdminSearchRank } from '@api/services/admin-search-rank';
import { AdminSearchService } from '@api/services/admin-search-service';

describe('AdminSearchRank', () => {
  it('puts the record whose number was typed before those that merely hold the digits', () => {
    const names = ['VP-581825', 'raffle:9', 'ORD-000818', '818', '8180'];
    const sorted = [...names].sort((a, b) => AdminSearchRank.of('818', a) - AdminSearchRank.of('818', b));
    expect(sorted.slice(0, 3)).toEqual(['818', 'ORD-000818', '8180']);
  });

  it('prefers a word that starts with the words over one that only contains them', () => {
    expect(AdminSearchRank.of('табло', 'Табло на мечтите')).toBeLessThan(AdminSearchRank.of('табло', 'Моето табло'));
    expect(AdminSearchRank.of('табло', 'Моето табло')).toBeLessThan(AdminSearchRank.of('табло', 'подтабло'));
  });
});

describe('AdminSearchService', () => {
  it('asks every collection before cutting the list, best answer first', async () => {
    const field = { name: 'number', type: 'text' };
    const collections = new Map<string, any>();
    for (let at = 0; at < 12; at += 1) collections.set(`noise${at}`, { pluginSlug: 'noise', collection: { slug: `noise${at}`, fields: [field] } });
    collections.set('orders', { pluginSlug: 'shop', collection: { slug: 'orders', admin: { useAsTitle: 'number' }, fields: [field] } });
    const db = {
      find: async (table: string) => {
        if (table === 'orders') return [{ id: 9, number: 'X-28181' }, { id: 7, number: 'ORD-000818' }];
        return table.startsWith('noise') ? [1, 2, 3, 4, 5].map((id) => ({ id, number: `raffle ${id}818${id}` })) : [];
      },
    };
    const found = await new AdminSearchService({ registeredCollections: collections } as any, db as any).search('818', null);
    expect(found.results[0]).toMatchObject({ source: 'orders', id: 7 });
    expect(found.results).toHaveLength(30);
  });

  it('finds a person by name and surname in either order, and nobody who has only one of them', async () => {
    const people = [{ id: 1, first_name: 'Мария', last_name: 'Петрова' }, { id: 2, first_name: 'Мария', last_name: 'Иванова' }];
    const db = { find: async (table: string) => (table === 'users' ? people : []) };
    const service = new AdminSearchService({ registeredCollections: new Map() } as any, db as any);
    for (const typed of ['мария иванова', 'Иванова Мария']) {
      expect((await service.search(typed, { ids: null } as any)).results.map((result) => result.id)).toEqual([2]);
    }
  });

  it('names people only to who may see them, and accounts only of the site asked from', async () => {
    const asked: [string, any][] = [];
    const db = { find: async (table: string, options: any) => { asked.push([table, options]); return [{ id: 7, email: 'maria@example.test' }]; } };
    const accounts = { pluginSlug: '', collection: { slug: 'users', fields: [{ name: 'email', type: 'email' }] } };
    const service = new AdminSearchService({ registeredCollections: new Map([['users', accounts]]) } as any, db as any);
    expect((await service.search('maria', null)).results).toEqual([]);
    expect(asked).toEqual([]);
    expect((await service.search('maria', { ids: [7] } as any)).results).toHaveLength(2);
    expect(asked[0]).toEqual(['users', expect.objectContaining({ where: { id: { in: [7] } } })]);
  });
});
