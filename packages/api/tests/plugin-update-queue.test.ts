import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformSettingsService, SystemConstants } from '@fromcode119/core';
import { PluginInstallOperationService } from '@api/services/plugin-install-operation-service';
import { PluginUpdateQueue } from '@api/services/plugin-update-queue';
import { PluginUpdateQueueRunner } from '@api/services/plugin-update-queue-runner';

const META = SystemConstants.META_KEY;
const rows = new Map<string, string>();
const db = {
  withPlatformAdmin: async (work: () => Promise<unknown>) => work(),
  find: async (_table: string, query: { where: { key: string } }) => (rows.has(query.where.key) ? [{ value: rows.get(query.where.key), tenant_id: null }] : []),
  update: async (_table: string, where: { key: string; value?: string }, data: { value: string }) => {
    if (where.value !== undefined && rows.get(where.key) !== where.value) return null;
    rows.set(where.key, data.value);
    return {};
  },
  insert: async (_table: string, data: { key: string; value: string }) => { rows.set(data.key, data.value); },
};
const logger = { info: vi.fn(), error: vi.fn() };
const platform = (state: string) => rows.set(META.FRAMEWORK_UPDATE_STATUS, JSON.stringify({ state, to: '99.0.0', reportedAt: new Date().toISOString() }));
const setup = () => {
  const manager = {
    updateAllFromMarketplace: vi.fn(async () => ({ updated: ['alpha'], failed: [] })),
    installOrUpdateFromMarketplace: vi.fn(async () => ({ slug: 'beta' })),
  };
  return { manager, queue: new PluginUpdateQueue(db), runner: new PluginUpdateQueueRunner(manager as any, db, logger) };
};

describe('plugin updates asked for during a platform update', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    rows.clear();
    vi.clearAllMocks();
    PlatformSettingsService.registerAccessor(async (key) => rows.get(key) ?? null);
  });
  afterEach(() => { vi.useRealTimers(); });

  it('wait for it, then run under the id they were followed by', async () => {
    const { manager, queue, runner } = setup();
    platform('updating');
    const { id } = await queue.add(PluginUpdateQueue.ALL);
    await runner.check();
    expect(manager.updateAllFromMarketplace).not.toHaveBeenCalled();
    expect(await queue.waiting(id)).toMatchObject({ id, status: 'running', phase: 'waiting-for-platform' });

    platform('succeeded');
    await runner.check();
    await vi.waitFor(async () => expect(await PluginInstallOperationService.getInstance().get(id)).toMatchObject({ status: 'completed' }));
    expect(manager.updateAllFromMarketplace).toHaveBeenCalledTimes(1);
    expect(await queue.isEmpty()).toBe(true);
  });

  it.each(['rolledBack', 'failed', 'held'])('run too when the platform update ended as %s', async (state) => {
    const { manager, queue, runner } = setup();
    platform(state);
    await queue.add(PluginUpdateQueue.ALL);
    await runner.check();
    await vi.waitFor(() => expect(manager.updateAllFromMarketplace).toHaveBeenCalledTimes(1));
  });

  it('run one at a time, the next only after a restart of the api had time to happen', async () => {
    const { manager, queue, runner } = setup();
    await queue.add('beta', '1.2.0');
    await queue.add(PluginUpdateQueue.ALL);
    await runner.check();
    await vi.waitFor(() => expect(manager.installOrUpdateFromMarketplace).toHaveBeenCalledWith('beta', expect.objectContaining({ version: '1.2.0' })));
    await runner.check();
    expect(manager.updateAllFromMarketplace).not.toHaveBeenCalled();
    vi.advanceTimersByTime(11_000);
    await runner.check();
    await vi.waitFor(() => expect(manager.updateAllFromMarketplace).toHaveBeenCalledTimes(1));
  });

  it('are kept once per plugin, and lost by neither of two apis writing at once', async () => {
    const { queue } = setup();
    const first = await queue.add('beta', '1.0.0');
    expect((await queue.add('beta', '1.1.0')).id).toBe(first.id);
    await Promise.all([new PluginUpdateQueue(db).add('gamma', '1.0.0'), new PluginUpdateQueue(db).add('delta', '1.0.0')]);
    expect(JSON.parse(rows.get(META.PLUGINS_UPDATE_QUEUE)!).map((entry: any) => `${entry.slug}@${entry.version}`).sort()).toEqual(['beta@1.1.0', 'delta@1.0.0', 'gamma@1.0.0']);
  });

  it('are taken by one api only, and again when that one died before starting', async () => {
    const { queue } = setup();
    await queue.add('beta', '1.0.0');
    const taken = await Promise.all([queue.take(), new PluginUpdateQueue(db).take()]);
    expect(taken.filter(Boolean)).toHaveLength(1);
    vi.advanceTimersByTime(61_000);
    expect(await queue.take()).toMatchObject({ slug: 'beta' });
  });
});
