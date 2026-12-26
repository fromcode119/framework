import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SystemConstants } from '@core/constants/system.constants';
import { PlatformSettingsService } from '@core/management/platform-settings-service';
import { PlatformUpdatingError } from '@core/management/platform-updating-error';
import { PlatformWorkGate } from '@core/management/platform-work-gate';

const META = SystemConstants.META_KEY;
const rows = new Map<string, string>();
const db = {
  withPlatformAdmin: async (work: () => Promise<unknown>) => work(),
  find: async (_table: string, query: { where: { key: string } }) => (rows.has(query.where.key) ? [{ value: rows.get(query.where.key), tenant_id: null }] : []),
  update: async (_table: string, where: { key: string }, data: { value: string }) => { rows.set(where.key, data.value); return {}; },
  insert: async (_table: string, data: { key: string; value: string }) => { rows.set(data.key, data.value); },
};
const updating = () => JSON.stringify({ state: 'updating', to: '99.0.0', reportedAt: new Date().toISOString() });

describe('PlatformWorkGate', () => {
  beforeEach(() => {
    rows.clear();
    PlatformSettingsService.registerAccessor(async (key) => rows.get(key) ?? null);
  });

  it('says plugins are being installed until the last install ends', async () => {
    let endFirst!: () => void;
    const first = PlatformWorkGate.whileInstallingPlugins(db, () => new Promise<void>((resolve) => { endFirst = resolve; }));
    await vi.waitFor(() => expect(endFirst).toBeTypeOf('function'));
    await PlatformWorkGate.whileInstallingPlugins(db, async () => undefined);
    expect(await PlatformWorkGate.pluginsInstalling()).toBe(true);
    endFirst();
    await first;
    expect(await PlatformWorkGate.pluginsInstalling()).toBe(false);
  });

  it('frees the platform when an install fails, and does not believe a mark left by a dead process', async () => {
    await expect(PlatformWorkGate.whileInstallingPlugins(db, async () => { throw new Error('no'); })).rejects.toThrow('no');
    expect(await PlatformWorkGate.pluginsInstalling()).toBe(false);
    rows.set(META.PLATFORM_WORK_RUNNING, JSON.stringify({ work: 'plugins', at: new Date(Date.now() - 3 * 60_000).toISOString() }));
    expect(await PlatformWorkGate.pluginsInstalling()).toBe(false);
  });

  it('refuses an install during an update, also one that began while the install was being marked', async () => {
    const install = vi.fn();
    rows.set(META.FRAMEWORK_UPDATE_STATUS, updating());
    await expect(PlatformWorkGate.whileInstallingPlugins(db, install)).rejects.toBeInstanceOf(PlatformUpdatingError);

    rows.clear();
    const racing = { ...db, insert: async (table: string, data: { key: string; value: string }) => { await db.insert(table, data); rows.set(META.FRAMEWORK_UPDATE_STATUS, updating()); } };
    await expect(PlatformWorkGate.whileInstallingPlugins(racing, install)).rejects.toBeInstanceOf(PlatformUpdatingError);
    expect(install).not.toHaveBeenCalled();
    expect(await PlatformWorkGate.pluginsInstalling()).toBe(false);
  });

  it('keeps an update in place and a plugin install apart, both ways', async () => {
    await PlatformWorkGate.whileUpdatingInPlace(db, async () => {
      await expect(PlatformWorkGate.whileInstallingPlugins(db, async () => undefined)).rejects.toBeInstanceOf(PlatformUpdatingError);
      expect(await PlatformWorkGate.platformUpdating()).toBe(true);
    });
    await PlatformWorkGate.whileInstallingPlugins(db, async () => {
      await expect(PlatformWorkGate.whileUpdatingInPlace(db, async () => undefined)).rejects.toThrow('Plugins are being installed');
    });
  });
});
