import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it } from 'vitest';
import { SsrRendererNodeToNativeMigration } from '@core/database/migrations/087_ssr_renderer_node_to_native';
import { SqlRenderer } from '@fromcode119/database';

describe('087_ssr_renderer_node_to_native', () => {
  let sqlite: InstanceType<typeof Database>;
  let db: any;
  const value = (tenant: string, key = 'ssr_renderer') =>
    (sqlite.prepare('SELECT value FROM _system_meta WHERE tenant_id = ? AND key = ?').get(tenant, key) as any)?.value;

  beforeEach(() => {
    sqlite = new Database(':memory:');
    db = {
      dialect: 'sqlite',
      execute: async (s: any) => { const r = SqlRenderer.SQLITE.render(s); sqlite.prepare(r.text).run(...(r.params ?? r.values ?? [])); },
      getColumns: async (table: string) => sqlite.prepare(`PRAGMA table_info(${table})`).all().map((row: any) => row.name),
    };
    sqlite.exec(`CREATE TABLE _system_meta (tenant_id TEXT, key TEXT, value TEXT NOT NULL);
      INSERT INTO _system_meta VALUES ('a','ssr_renderer','node'),('b','ssr_renderer','compare'),('c','ssr_renderer','native'),
        ('d','other_key','node'),(NULL,'ssr_renderer','node')`);
  });

  it('moves a stored node to native and leaves every other value and key alone', async () => {
    await new SsrRendererNodeToNativeMigration().up(db);
    expect(value('a')).toBe('native');
    expect(value('b')).toBe('compare');
    expect(value('c')).toBe('native');
    expect(value('d', 'other_key')).toBe('node');
    expect((sqlite.prepare('SELECT value FROM _system_meta WHERE tenant_id IS NULL').get() as any).value).toBe('native');
  });

  it('does nothing where there is no settings table', async () => {
    sqlite.exec('DROP TABLE _system_meta');
    await expect(new SsrRendererNodeToNativeMigration().up(db)).resolves.toBeUndefined();
  });
});
