import Database from 'better-sqlite3';
import { describe, it, expect, beforeEach } from 'vitest';
import { MediaFoldersTenantColumnMigration } from '@core/database/migrations/084_media_folders_tenant_column';
import { SqlRenderer } from '@fromcode119/database';

describe('084_media_folders_tenant_column', () => {
  let sqlite: InstanceType<typeof Database>;
  let db: any;
  const columns = () => sqlite.prepare('PRAGMA table_info(media_folders)').all().map((row: any) => row.name);

  beforeEach(() => {
    sqlite = new Database(':memory:');
    db = {
      dialect: 'sqlite',
      supportsTenantIsolation: () => false,
      execute: async (s: any) => { sqlite.exec(SqlRenderer.SQLITE.render(s).text); },
      getColumns: async (table: string) => sqlite.prepare(`PRAGMA table_info(${table})`).all().map((row: any) => row.name),
    };
  });

  it('adds tenant_id to a media_folders table that has never had a site', async () => {
    sqlite.exec('CREATE TABLE media_folders (id INTEGER PRIMARY KEY, name TEXT NOT NULL, parent_id INTEGER)');
    await new MediaFoldersTenantColumnMigration().up(db);
    expect(columns()).toContain('tenant_id');
    // The column the schema declares can now be read on a site-less deployment.
    expect(() => sqlite.prepare('SELECT tenant_id FROM media_folders').all()).not.toThrow();
  });

  it('leaves a table that already has the column alone, and runs again without failing', async () => {
    sqlite.exec('CREATE TABLE media_folders (id INTEGER PRIMARY KEY, name TEXT NOT NULL, tenant_id TEXT)');
    await new MediaFoldersTenantColumnMigration().up(db);
    await new MediaFoldersTenantColumnMigration().up(db);
    expect(columns().filter((name: string) => name === 'tenant_id')).toHaveLength(1);
  });

  it('asks the driver to add the column the way the isolation sweep does, where isolation is supported', async () => {
    const added: string[] = [];
    await new MediaFoldersTenantColumnMigration().up({
      supportsTenantIsolation: () => true,
      getColumns: async () => ['id', 'name'],
      tenantIsolation: { addTenantColumn: async (table: string) => { added.push(table); } },
    } as any);
    expect(added).toEqual(['media_folders']);
  });
});
