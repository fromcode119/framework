import { describe, expect, it } from 'vitest';
import { SystemConstants } from '@core/constants/system.constants';
import { CircleAdminService } from '@core/tenant/circles/circle-admin-service';

/** Tables in memory: what is asserted is which memberships the service leaves behind. */
class Store {
  readonly tables: Record<string, Array<Record<string, any>>> = {
    [SystemConstants.TABLE.SITE_CIRCLES]: [{ id: 'c' }],
    [SystemConstants.TABLE.USERS]: [{ id: 5, email: 'ivan@example.com', account_scope: 'console' }],
    [SystemConstants.TABLE.TENANT_MEMBERSHIPS]: [],
    [SystemConstants.TABLE.CIRCLE_ADMINS]: [],
    [SystemConstants.TABLE.CIRCLE_ADMIN_GRANTS]: [],
  };

  sites = [{ id: 'a', circleId: 'c' }, { id: 'b', circleId: 'c' }];

  private matching(table: string, where: Record<string, unknown> = {}) {
    return (this.tables[table] ?? []).filter((row) => Object.entries(where).every(([key, value]) => String(row[key]) === String(value)));
  }

  readonly db = {
    find: async (table: string, options: any = {}) => this.matching(table, options.where).map((row) => ({ ...row })),
    findOne: async (table: string, where: Record<string, unknown>) => this.matching(table, where)[0] ?? null,
    insert: async (table: string, row: Record<string, unknown>) => { (this.tables[table] ??= []).push({ ...row }); },
    update: async (table: string, where: Record<string, unknown>, patch: Record<string, unknown>) => {
      for (const row of this.matching(table, where)) Object.assign(row, patch);
    },
    delete: async (table: string, where: Record<string, unknown>) => {
      const gone = new Set(this.matching(table, where));
      this.tables[table] = this.tables[table].filter((row) => !gone.has(row));
    },
    withTenant: async <T>(_id: string, fn: () => Promise<T>) => fn(),
  };

  readonly registry = { list: async () => this.sites };

  roles(siteId: string): string[] | null {
    const row = this.matching(SystemConstants.TABLE.TENANT_MEMBERSHIPS, { tenant_id: siteId })[0];
    return row ? JSON.parse(row.roles) : null;
  }

  join(siteId: string, roles: string[]): void {
    this.tables[SystemConstants.TABLE.TENANT_MEMBERSHIPS].push({ user_id: '5', tenant_id: siteId, roles: JSON.stringify(roles), state: 'active' });
  }

  service(): CircleAdminService {
    return new CircleAdminService(this.db, this.registry as any);
  }
}

describe('CircleAdminService', () => {
  it('makes the account an administrator of every site of the circle, and of one added later', async () => {
    const store = new Store();
    await store.service().add('c', 'ivan@example.com');
    store.sites.push({ id: 'd', circleId: 'c' });
    await store.service().sync('c');

    expect([store.roles('a'), store.roles('b'), store.roles('d')]).toEqual([['admin'], ['admin'], ['admin']]);
  });

  it('returns each site to what the account had there before', async () => {
    const store = new Store();
    store.join('a', ['customer']);
    await store.service().add('c', 'ivan@example.com');
    expect(store.roles('a')).toEqual(['customer', 'admin']);
    await store.service().remove('c', '5');

    expect(store.roles('a')).toEqual(['customer']);
    expect(store.roles('b')).toBeNull();
  });

  it('leaves a site’s own administrator an administrator, and takes the role back from a site that leaves', async () => {
    const store = new Store();
    store.join('a', ['admin']);
    await store.service().add('c', 'ivan@example.com');
    store.sites = [{ id: 'a', circleId: 'c' }, { id: 'b', circleId: '' }];
    await store.service().sync('c');
    await store.service().remove('c', '5');

    expect(store.roles('a')).toEqual(['admin']);
    expect(store.roles('b')).toBeNull();
  });

  it('refuses an email nobody in the circle or the console has', async () => {
    await expect(new Store().service().add('c', 'who@example.com')).rejects.toMatchObject({ statusCode: 400 });
  });
});
