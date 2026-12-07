import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { TenantHostPluginsMigration } from '@core/database/migrations/086_tenant_host_plugins';
import { SqlRenderer } from '@fromcode119/database';

describe('086_tenant_host_plugins', () => {
  let sqlite: InstanceType<typeof Database>;
  let db: any;
  const columns = () => sqlite.prepare('PRAGMA table_info(_system_tenants)').all().map((row: any) => row.name);

  beforeEach(() => {
    sqlite = new Database(':memory:');
    db = {
      dialect: 'sqlite',
      execute: async (s: any) => { sqlite.exec(SqlRenderer.SQLITE.render(s).text); },
      getColumns: async (table: string) => sqlite.prepare(`PRAGMA table_info(${table})`).all().map((row: any) => row.name),
    };
  });

  it('adds a nullable column, leaving existing rows unbound', async () => {
    sqlite.exec("CREATE TABLE _system_tenants (id TEXT PRIMARY KEY); INSERT INTO _system_tenants (id) VALUES ('a')");
    await new TenantHostPluginsMigration().up(db);
    expect(columns()).toContain('host_plugins');
    expect((sqlite.prepare('SELECT host_plugins FROM _system_tenants').get() as any).host_plugins).toBeNull();
  });

  it('runs again without failing, and does nothing where there is no tenants table', async () => {
    sqlite.exec('CREATE TABLE _system_tenants (id TEXT PRIMARY KEY)');
    await new TenantHostPluginsMigration().up(db);
    await new TenantHostPluginsMigration().up(db);
    expect(columns().filter((name: string) => name === 'host_plugins')).toHaveLength(1);
    sqlite.exec('DROP TABLE _system_tenants');
    await expect(new TenantHostPluginsMigration().up(db)).resolves.toBeUndefined();
  });
});
