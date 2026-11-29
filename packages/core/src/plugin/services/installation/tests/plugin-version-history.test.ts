import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BackupService } from '@core/management/backup-service';
import { BackupSectionKey } from '@core/management/enums/backup-section-key.enum';
import { PluginVersionHistory } from '@core/plugin/services/installation/plugin-version-history';

/** The versions kept when a plugin was replaced — whatever it was installed from — and putting one back. */
describe('PluginVersionHistory', () => {
  let root = '';
  const plugin = (slug: string, version: string) => {
    const dir = path.join(root, 'plugins', slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ slug, version }));
    fs.writeFileSync(path.join(dir, 'index.js'), `v${version}`);
    return dir;
  };
  const keep = async (slug: string, version: string) => {
    await BackupService.create(slug, plugin(slug, version), BackupSectionKey.PLUGINS);
    await new Promise((resolve) => setTimeout(resolve, 5));
  };

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'version-history-'));
    vi.spyOn(BackupService as any, 'getBackupsDir').mockReturnValue(path.join(root, 'backups'));
  });
  afterEach(() => { vi.restoreAllMocks(); fs.rmSync(root, { recursive: true, force: true }); });

  it('lists the kept versions of exactly this plugin, newest first', async () => {
    await keep('shop', '0.1.1');
    await keep('shop', '0.1.2');
    await keep('shop-payments', '9.9.9');
    expect((await PluginVersionHistory.kept('shop')).map((entry) => entry.version)).toEqual(['0.1.2', '0.1.1']);
  });

  it('cleaning up one plugin keeps the backups of another whose slug starts the same', async () => {
    await keep('shop-payments', '9.9.9');
    for (const version of ['0.1.1', '0.1.2', '0.1.3', '0.1.4']) await keep('shop', version);
    expect((await PluginVersionHistory.kept('shop-payments')).map((entry) => entry.version)).toEqual(['9.9.9']);
    expect((await PluginVersionHistory.kept('shop')).map((entry) => entry.version)).toEqual(['0.1.4', '0.1.3', '0.1.2']);
  });

  it('hands over the kept version asked for, and refuses one that is not kept', async () => {
    await keep('shop', '0.1.1');
    await keep('shop', '0.1.2');
    const code = await PluginVersionHistory.useKept('shop', '0.1.1', async (dir) => fs.readFileSync(path.join(dir, 'index.js'), 'utf8'));
    expect(code).toBe('v0.1.1');
    await expect(PluginVersionHistory.useKept('shop', '0.0.9', async () => 'never')).rejects.toThrow('is not kept');
  });
});
