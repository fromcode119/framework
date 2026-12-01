import { describe, expect, it } from 'vitest';
import { SiteCircleService } from '@core/tenant/circles/site-circle-service';

/** The registry and the circle table in memory: the rules are the service's, not the database's. */
class Store {
  readonly circles: Array<Record<string, unknown>> = [];
  readonly sites = [{ id: '1', slug: 'one', circleId: '' }, { id: '2', slug: 'two', circleId: '' }, { id: '3', slug: 'three', circleId: '' }];

  readonly db = {
    find: async () => [...this.circles],
    insert: async (_table: string, row: Record<string, unknown>) => { this.circles.push(row); },
    update: async (_table: string, where: { id: string }, patch: Record<string, unknown>) => {
      Object.assign(this.circles.find((row) => row.id === where.id) as object, patch);
    },
    delete: async (_table: string, where: { id: string }) => {
      this.circles.splice(this.circles.findIndex((row) => row.id === where.id), 1);
    },
  };

  readonly registry = {
    list: async () => this.sites.map((site) => ({ ...site })),
    setCircle: async (id: string, circleId: string) => { this.sites.find((site) => site.id === id)!.circleId = circleId; },
  };

  service(): SiteCircleService {
    const accounts = { accounts: async () => [], apply: async () => undefined };
    const admins = { ensureMayJoinSites: async () => undefined, sync: async () => undefined, removeAll: async () => undefined };
    const sessions = { removeCircle: async () => undefined };
    return new SiteCircleService(this.db, this.registry as any, accounts as any, admins as any, sessions as any);
  }
}

describe('SiteCircleService', () => {
  it('puts the chosen sites in the circle and leaves the others on their own', async () => {
    const store = new Store();
    const circle = await store.service().create({ name: ' Shops ', siteIds: ['1', '2'] });

    expect(circle.toJSON()).toMatchObject({ name: 'Shops', siteIds: ['1', '2'] });
    expect(store.sites[2].circleId).toBe('');
  });

  it('takes a site out when a change no longer lists it', async () => {
    const store = new Store();
    const circle = await store.service().create({ name: 'Shops', siteIds: ['1', '2'] });
    const changed = await store.service().update(circle.id, { name: 'Shops', siteIds: ['2', '3'] });

    expect(changed.siteIds).toEqual(['2', '3']);
    expect(store.sites[0].circleId).toBe('');
  });

  it('refuses a site another circle holds, and changes nothing', async () => {
    const store = new Store();
    await store.service().create({ name: 'Shops', siteIds: ['1'] });

    await expect(store.service().create({ name: 'Blogs', siteIds: ['2', '1'] })).rejects.toMatchObject({ statusCode: 409 });
    expect(store.circles).toHaveLength(1);
    expect(store.sites[1].circleId).toBe('');
  });

  it.each([
    [{ name: '', siteIds: ['1'] }, 400],
    [{ name: 'x'.repeat(81), siteIds: ['1'] }, 400],
    [{ name: 'Shops', siteIds: [] }, 400],
    [{ name: 'Shops', siteIds: ['9'] }, 400],
  ])('refuses %o', async (input, statusCode) => {
    const store = new Store();

    await expect(store.service().create(input)).rejects.toMatchObject({ statusCode });
    expect(store.circles).toHaveLength(0);
  });

  it('keeps the sign-in settings, and shows the defaults the console offers', async () => {
    const store = new Store();
    const circle = await store.service().create({ name: 'Shops', siteIds: ['1', '2'] });
    expect(circle.toJSON()).toMatchObject({ signInPage: 'own', signInSiteId: '1', recognition: 'immediate' });

    const changed = await store.service().update(circle.id, { name: 'Shops', siteIds: ['1', '2'], signInPage: 'common', signInSiteId: '2', recognition: 'on_sign_in' });
    expect(changed.toJSON()).toMatchObject({ signInPage: 'common', signInSiteId: '2', recognition: 'on_sign_in' });

    const without = await store.service().update(circle.id, { name: 'Shops', siteIds: ['1', '3'] });
    expect(without.toJSON()).toMatchObject({ signInPage: 'common', signInSiteId: '1' });
  });

  it('refuses a sign-in address outside the circle and a value that names nothing', async () => {
    const store = new Store();

    await expect(store.service().create({ name: 'Shops', siteIds: ['1'], signInSiteId: '3' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(store.service().create({ name: 'Shops', siteIds: ['1'], signInPage: 'both' })).rejects.toMatchObject({ statusCode: 400 });
    expect(store.circles).toHaveLength(0);
  });

  it('refuses a second circle with the same name, whatever its case', async () => {
    const store = new Store();
    await store.service().create({ name: 'Shops', siteIds: ['1'] });

    await expect(store.service().create({ name: 'shops', siteIds: ['2'] })).rejects.toMatchObject({ statusCode: 409 });
  });

  it('leaves every site on its own when the circle is deleted', async () => {
    const store = new Store();
    const circle = await store.service().create({ name: 'Shops', siteIds: ['1', '2'] });
    await store.service().remove(circle.id);

    expect(store.circles).toHaveLength(0);
    expect(store.sites.map((site) => site.circleId)).toEqual(['', '', '']);
  });
});
