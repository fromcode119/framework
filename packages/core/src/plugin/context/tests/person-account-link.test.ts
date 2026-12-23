import { describe, expect, it } from 'vitest';
import { PersonAccountLink } from '@core/plugin/services/people/person-account-link';

function tables(people: any[], users: any[]) {
  const pick = (name: unknown) => (name === 'people' ? people : users);
  const fits = (row: any, where: any) => Object.entries(where).every(([k, v]) => (k === 'account_scope' ? true : (row[k] ?? null) === v));
  return {
    people,
    findOne: async (name: unknown, where: any) => pick(name).find((row) => fits(row, where)) ?? null,
    update: async (name: unknown, where: any, data: any) => Object.assign(pick(name).find((row) => fits(row, where)), data),
  };
}

describe('PersonAccountLink', () => {
  it('gives an account made after its person to that person', async () => {
    const db = tables([{ id: 5, email: 'buyer@shop.test', userId: null }], []);
    await PersonAccountLink.claim(db, 9, 'buyer@shop.test');
    expect(db.people[0].userId).toBe(9);
  });

  it('leaves a person who already has an account, and an account that already has its person', async () => {
    const db = tables([{ id: 5, email: 'a@shop.test', userId: 1 }, { id: 6, email: 'b@shop.test', userId: null }], [{ id: 1, email: 'b@shop.test' }]);
    await PersonAccountLink.claim(db, 9, 'a@shop.test');
    await PersonAccountLink.claim(db, 1, 'b@shop.test');
    expect(db.people.map((row) => row.userId)).toEqual([1, null]);
    expect(await PersonAccountLink.accountFor(db, 'b@shop.test')).toBeNull();
  });

  it('finds the account of a person written after it', async () => {
    expect(await PersonAccountLink.accountFor(tables([], [{ id: 3, email: 'c@shop.test' }]), ' C@shop.test')).toBe(3);
  });
});
