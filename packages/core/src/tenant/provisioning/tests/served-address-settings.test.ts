import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AddressesNoSiteServesMigration } from '@core/database/migrations/098_addresses_no_site_serves';
import { ProcessSignal } from '@core/signals/enums/process-signal.enum';
import { ProcessSignals } from '@core/signals/process-signals';
import { TenantRegistryService } from '@core/tenant/provisioning/tenant-registry-service';
import { TenantResolverService } from '@core/tenant/tenant-resolver-service';
import { Sql } from '@fromcode119/database';

type Row = Record<string, any>;

/** Rows by table, filtered the way the database filters them: a null in the filter means the platform's row. */
class Store {
  constructor(readonly tables: Record<string, Row[]>) {}
  private rows(table: string, where: Row = {}): Row[] {
    return (this.tables[table] ?? []).filter((row) => Object.entries(where).every(([key, value]) => (row[key] ?? null) === value));
  }
  async find(table: string, options: any = {}) { return this.rows(table, options.where).map((row) => ({ ...row })); }
  async findOne(table: string, where: Row) { const row = this.rows(table, where)[0]; return row ? { ...row } : null; }
  async update(table: string, where: Row, patch: Row) { for (const row of this.rows(table, where)) Object.assign(row, patch); }
  async delete(table: string, where: Row) { const gone = this.rows(table, where); this.tables[table] = (this.tables[table] ?? []).filter((row) => !gone.includes(row)); }
  async withTenant<T>(_id: string, fn: () => Promise<T>) { return fn(); }
  async withPlatformAdmin<T>(fn: () => Promise<T>) { return fn(); }
  meta(key: string, owner: string | null) { return this.rows('_system_meta', { key, tenant_id: owner })[0]?.value; }
}

const site = (id: string, primary_host: string, host_aliases: string[] = []): Row => ({ id, slug: id, kind: 'site', state: 'active', primary_host, host_aliases });
const meta = (key: string, value: string, tenant_id: string | null = null): Row => ({ key, value, tenant_id });

const store = (tenants: Row[], rows: Row[]) => new Store({ _system_tenants: tenants, _system_meta: rows });
const registry = (db: Store) => new TenantRegistryService(db, new TenantResolverService(db as any));
const migrate = (db: Store) => new AddressesNoSiteServesMigration().up(db as any, Sql, {
  forEachTenant: async (fn: (id: string) => Promise<void>) => {
    const ids = db.tables._system_tenants.map((row) => row.id);
    for (const id of ids.length ? ids : ['']) await fn(id);
  },
} as any);

let announced: any[] = [];
let off: () => void;
beforeEach(() => { announced = []; off = ProcessSignals.on(ProcessSignal.SETTINGS_WRITTEN, (payload) => announced.push(payload)); });
afterEach(() => off());

describe('an address taken off a site', () => {
  const rows = () => [
    meta('platform_domain', 'shop.acme.test'), meta('platform_domain', 'shop.acme.test', 'acme'),
    meta('domain_aliases', '["acme.test","shop.acme.test","old.shop.acme.test"]'), meta('domain_aliases', '["www.acme.test","shop.acme.test","partner.test"]', 'acme'),
    meta('admin_url', 'https://console.test'),
  ];

  it('leaves the site\'s settings, and the platform\'s keep only what is served', async () => {
    const db = store([site('acme', 'acme.test', ['www.acme.test', 'shop.acme.test'])], rows());
    await registry(db).update('acme', { hostAliases: ['www.acme.test'] });
    expect(db.meta('platform_domain', null)).toBe('');
    expect(db.meta('platform_domain', 'acme')).toBe('');
    expect(JSON.parse(db.meta('domain_aliases', null))).toEqual(['acme.test']);
    expect(JSON.parse(db.meta('domain_aliases', 'acme'))).toEqual(['www.acme.test', 'partner.test']);
    expect(announced).toHaveLength(1);
    expect([...announced[0].keys].sort()).toEqual(['domain_aliases', 'platform_domain']);
  });

  it('writes nothing when no address is taken off', async () => {
    const db = store([site('acme', 'acme.test', ['www.acme.test', 'shop.acme.test'])], rows());
    await registry(db).update('acme', { state: 'suspended' });
    expect(db.meta('platform_domain', null)).toBe('shop.acme.test');
    expect(announced).toHaveLength(0);
  });

  it('stays trusted while the platform itself is on it, or a host below it is served', async () => {
    const db = store([site('acme', 'acme.test', ['console.test', 'root.test']), site('other', 'www.root.test')], [
      meta('domain_aliases', '["console.test","root.test"]'), meta('admin_url', 'https://console.test/admin'),
    ]);
    await registry(db).update('acme', { hostAliases: [] });
    expect(JSON.parse(db.meta('domain_aliases', null))).toEqual(['console.test', 'root.test']);
  });

  it('is forgotten once the last host below it goes, when it was taken off first', async () => {
    const db = store([site('acme', 'acme.test', ['root.test', 'www.root.test'])], [meta('domain_aliases', '["root.test"]')]);
    await registry(db).update('acme', { hostAliases: ['www.root.test'] });
    expect(db.meta('domain_aliases', null)).toBe('["root.test"]');
    await registry(db).update('acme', { hostAliases: [] });
    expect(db.meta('domain_aliases', null)).toBe('[]');
  });

  it('goes with a removed site, but not when that leaves an installation without sites', async () => {
    const aliases = () => [meta('domain_aliases', '["acme.test"]')];
    const two = store([site('acme', 'acme.test'), site('other', 'other.test')], aliases());
    await registry(two).remove('acme');
    expect(two.meta('domain_aliases', null)).toBe('[]');
    const last = store([site('acme', 'acme.test')], aliases());
    await registry(last).remove('acme');
    expect(last.meta('domain_aliases', null)).toBe('["acme.test"]');
  });
});

describe('098_addresses_no_site_serves', () => {
  it('clears what is left over and keeps a site\'s own trusted domains', async () => {
    const db = store([site('acme', 'acme.test', ['www.acme.test'])], [
      meta('platform_domain', 'shop.acme.test'), meta('platform_domain', 'shop.acme.test', 'acme'),
      meta('domain_aliases', '["acme.test","shop.acme.test"]'), meta('domain_aliases', '["partner.test"]', 'acme'),
    ]);
    await migrate(db);
    expect(db.meta('platform_domain', null)).toBe('');
    expect(db.meta('platform_domain', 'acme')).toBe('');
    expect(db.meta('domain_aliases', null)).toBe('["acme.test"]');
    expect(db.meta('domain_aliases', 'acme')).toBe('["partner.test"]');
  });

  it('leaves an installation without sites alone', async () => {
    const db = store([], [meta('platform_domain', 'old.test'), meta('domain_aliases', '["old.test"]')]);
    await migrate(db);
    expect(db.meta('platform_domain', null)).toBe('old.test');
    expect(db.meta('domain_aliases', null)).toBe('["old.test"]');
  });
});
