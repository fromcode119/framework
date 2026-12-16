import { afterEach, describe, expect, it, vi } from 'vitest';
import { PluginHost } from '@core/plugin/host/plugin-host';
import { ApiWorkers } from '@core/cluster/api-workers';
import { SpawnerClient } from '@core/process/spawner-client';

/**
 * Every way a swap can end must leave a process serving, or something that will start one. An update that
 * succeeds is covered by `plugin-host-relaunch-died.test.ts`; these are the other ways out.
 */
describe('a swap that ends with no process', () => {
  afterEach(() => { SpawnerClient.publish(null); vi.restoreAllMocks(); });

  const hostWith = (relaunch: (host: any) => Promise<void>) => {
    const host = Object.create(PluginHost.prototype) as any;
    Object.assign(host, {
      slug: 'swap-probe', guest: { pid: 89, launcher: { name: 'older' } }, channel: { isClosed: false },
      stopping: false, restarting: false,
      settings: { forPlugin: () => ({ memoryMb: 256, timeoutMs: 1000 }) }, logger: { info() {}, warn() {}, error() {} },
      restart: vi.fn(async () => undefined), relaunch: () => relaunch(host),
    });
    return host;
  };

  it('restarts after an update that failed and took the old process with it', async () => {
    const host = hostWith(async (h) => { h.guest = null; throw new Error('onInit failed'); });

    await expect(host.reload({})).rejects.toThrow('onInit failed');

    expect(host.restart).toHaveBeenCalledOnce();
  });

  it('restarts after a move to a newer extension-host that lost the process', async () => {
    SpawnerClient.publish({ name: 'newer' } as any);
    const host = hostWith(async (h) => { h.guest = null; throw new Error('the new host refused'); });

    expect(await host.moveToCurrentHost()).toBe(false);

    expect(host.restart).toHaveBeenCalledOnce();
  });

  /** An api process that does not start plugin processes attaches to the one api process 0 starts. */
  const waitingHost = (serving: boolean, answers: unknown[]) => {
    vi.spyOn(ApiWorkers, 'startsPluginProcesses').mockReturnValue(false);
    const host = hostWith(async () => undefined);
    delete host.relaunch;
    const waitForShared = vi.fn(async () => answers.shift() ?? null);
    Object.assign(host, { guest: null, channel: serving ? { isClosed: false } : null, waitForShared });
    return { host, waitForShared };
  };

  it('keeps waiting for the replacement while it has no process of its own', async () => {
    const next = { guest: { pid: 305 } };
    const { host, waitForShared } = waitingHost(false, [null, null, next]);

    expect(await host.waitForReplacement(null)).toBe(next);
    expect(waitForShared).toHaveBeenCalledTimes(3);
  });

  it('keeps the process it has when no replacement comes', async () => {
    const { host, waitForShared } = waitingHost(true, []);

    expect(await host.waitForReplacement(null)).toBeNull();
    expect(waitForShared).toHaveBeenCalledTimes(1);
  });
});
