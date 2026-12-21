import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { FrameworkRootLocator } from '@core/config/framework-root-locator';
import { BackupCatalogService } from '@core/management/backup-catalog-service';
import { BackupCatalogGroupKey } from '@core/management/enums/backup-catalog-group-key.enum';
import { NightlyBackupRestore } from '@core/management/nightly/nightly-backup-restore';
import { NightlyBackupRun } from '@core/management/nightly/nightly-backup-run';
import { NightlyBackupStore } from '@core/management/nightly/nightly-backup-store';

describe('NightlyBackupRun', () => {
  let root = '';
  const saved: Record<string, string | undefined> = {};
  const settings = new Map<string, string>([
    ['backup_nightly_mode', 'platform'], ['backup_nightly_at', '03:30'],
    ['backup_keep_daily', '14'], ['backup_keep_weekly', '8'], ['backup_keep_monthly', '3'],
  ]);
  const run = () => new NightlyBackupRun(async (key) => settings.get(key) ?? null);
  const live = (...parts: string[]) => path.join(root, ...parts);

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-backup-'));
    for (const key of ['FROMCODE_PROJECT_ROOT', 'DATABASE_URL', 'DATABASE_MIGRATION_URL']) saved[key] = process.env[key];
    process.env.FROMCODE_PROJECT_ROOT = root;
    delete process.env.DATABASE_URL;
    delete process.env.DATABASE_MIGRATION_URL;
    fs.writeFileSync(live('package.json'), JSON.stringify({ name: '@fromcode119/framework' }));
    fs.mkdirSync(live('public', 'uploads'), { recursive: true });
    fs.mkdirSync(live('data', 'plugins', 'empty'), { recursive: true });
    fs.mkdirSync(live('plugins', 'shop', '.npm-cache'), { recursive: true });
    fs.writeFileSync(live('public', 'uploads', 'photo.jpg'), 'photo-1');
    fs.writeFileSync(live('data', 'notes.txt'), 'notes-1');
    fs.writeFileSync(live('plugins', 'shop', 'index.js'), 'plugin');
    fs.writeFileSync(live('plugins', 'shop', '.npm-cache', 'blob'), 'cache');
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    FrameworkRootLocator.forget();
    settings.set('backup_nightly_mode', 'platform');
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('makes no copy before the hour, nor in any mode but platform', async () => {
    expect(await run().runIfDue(new Date(2026, 11, 21, 3, 29))).toBe(false);
    settings.set('backup_nightly_mode', 'server');
    expect(await run().runIfDue(new Date(2026, 11, 21, 4, 0))).toBe(false);
    settings.set('backup_nightly_mode', 'off');
    expect(await run().runIfDue(new Date(2026, 11, 21, 4, 0))).toBe(false);
    expect(new NightlyBackupStore().list()).toEqual([]);
  });

  it('copies once a day, links what did not change, and restores a day exactly', async () => {
    expect(await run().runIfDue(new Date(2026, 11, 20, 3, 31))).toBe(true);
    expect(await run().runIfDue(new Date(2026, 11, 20, 9, 0))).toBe(false);

    fs.writeFileSync(live('data', 'notes.txt'), 'notes-2, longer');
    expect(await run().runIfDue(new Date(2026, 11, 21, 3, 31))).toBe(true);

    const [today, yesterday] = new NightlyBackupStore().list();
    expect([today.name, yesterday.name]).toEqual(['2026-12-21', '2026-12-20']);
    const copied = (snapshot: typeof today, ...parts: string[]) => path.join(snapshot.path, 'files', ...parts);
    expect(fs.statSync(copied(today, 'uploads', 'photo.jpg')).ino).toBe(fs.statSync(copied(yesterday, 'uploads', 'photo.jpg')).ino);
    expect(fs.statSync(copied(today, 'data', 'notes.txt')).ino).not.toBe(fs.statSync(copied(yesterday, 'data', 'notes.txt')).ino);
    expect(fs.existsSync(copied(today, 'plugins', 'shop', '.npm-cache'))).toBe(false);
    expect(today.manifest.addedBytes).toBe('notes-2, longer'.length);
    expect(new NightlyBackupStore().readStatus()).toMatchObject({ lastSnapshot: '2026-12-21', lastError: null });

    fs.writeFileSync(live('public', 'uploads', 'photo.jpg'), 'photo-broken');
    fs.writeFileSync(live('public', 'uploads', 'added-later.jpg'), 'new');
    await NightlyBackupRestore.restore(yesterday);
    expect(fs.readFileSync(live('public', 'uploads', 'photo.jpg'), 'utf8')).toBe('photo-1');
    expect(fs.readFileSync(live('data', 'notes.txt'), 'utf8')).toBe('notes-1');
    expect(fs.existsSync(live('public', 'uploads', 'added-later.jpg'))).toBe(false);
    expect(fs.readFileSync(live('plugins', 'shop', '.npm-cache', 'blob'), 'utf8')).toBe('cache');
    expect(fs.statSync(live('data', 'plugins', 'empty')).isDirectory()).toBe(true);
    // The copy itself is untouched by the restore: its files are never written to.
    expect(fs.readFileSync(copied(today, 'data', 'notes.txt'), 'utf8')).toBe('notes-2, longer');
  });

  it('names what it could not read, and a restore leaves that alone', async () => {
    const locked = live('data', 'plugins', 'shop');
    fs.mkdirSync(locked, { recursive: true });
    fs.writeFileSync(path.join(locked, 'state.json'), 'private');
    fs.chmodSync(locked, 0o000);
    try {
      expect(await run().runIfDue(new Date(2026, 11, 21, 3, 31))).toBe(true);
      const status = new NightlyBackupStore().readStatus();
      expect(status?.lastWarnings.join(' ')).toContain(path.join('data', 'plugins', 'shop'));

      await NightlyBackupRestore.restore(new NightlyBackupStore().list()[0]);
      fs.chmodSync(locked, 0o700);
      expect(fs.readFileSync(path.join(locked, 'state.json'), 'utf8')).toBe('private');
    } finally {
      fs.chmodSync(locked, 0o700);
    }
  });

  it('drops setuid bits, keeps a symlink as a link without reading through it, and locks the copies folder', async () => {
    fs.writeFileSync(live('plugins', 'shop', 'tool'), 'x');
    fs.chmodSync(live('plugins', 'shop', 'tool'), 0o4755);
    fs.writeFileSync(live('secret.txt'), 'server secret');
    fs.symlinkSync(live('secret.txt'), live('public', 'uploads', 'link.jpg'));
    expect(await run().runIfDue(new Date(2026, 11, 21, 4, 0))).toBe(true);
    const [copy] = new NightlyBackupStore().list();
    expect(fs.statSync(path.join(copy.path, 'files', 'plugins', 'shop', 'tool')).mode & 0o7777).toBe(0o755);
    expect(fs.readlinkSync(path.join(copy.path, 'files', 'uploads', 'link.jpg'))).toBe(live('secret.txt'));
    expect(fs.statSync(path.join(root, 'backups', 'nightly')).mode & 0o777).toBe(0o700);
  });

    it('deletes the copies the keep numbers no longer hold', async () => {
    settings.set('backup_keep_daily', '1');
    settings.set('backup_keep_weekly', '0');
    settings.set('backup_keep_monthly', '0');
    try {
      expect(await run().runIfDue(new Date(2026, 11, 20, 4, 0))).toBe(true);
      expect(await run().runIfDue(new Date(2026, 11, 21, 4, 0))).toBe(true);
      expect(new NightlyBackupStore().list().map((snapshot) => snapshot.name)).toEqual(['2026-12-21']);
    } finally {
      settings.set('backup_keep_daily', '14');
      settings.set('backup_keep_weekly', '8');
      settings.set('backup_keep_monthly', '3');
    }
  });

  it('lists each copy once in the backups catalog and never the files inside it', async () => {
    fs.writeFileSync(live('public', 'uploads', 'old-archive.tar.gz'), 'not a backup');
    await run().runIfDue(new Date(2026, 11, 21, 4, 0));
    const groups = await new BackupCatalogService().listBackupGroups();
    expect(groups.map((group) => group.key)).toEqual([BackupCatalogGroupKey.NIGHTLY]);
    expect(groups[0].items).toHaveLength(1);
    const item = await new BackupCatalogService().resolveById(groups[0].items[0].id);
    expect(item.absolutePath).toBe(path.join(root, 'backups', 'nightly', '2026-12-21'));
  });
});
