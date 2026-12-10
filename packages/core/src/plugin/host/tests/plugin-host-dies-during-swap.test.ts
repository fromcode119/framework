import { afterEach, describe, expect, it, vi } from 'vitest';
import { PluginHost } from '@core/plugin/host/plugin-host';
import { SpawnerClient } from '@core/process/spawner-client';

/**
 * The serving process can die while a swap is under way, and a death during a swap was ignored: the swap
 * then ended with no process and nothing that would ever start one (production, 2026-12-10).
 */
describe('a plugin process that dies while its swap is under way', () => {
  afterEach(() => { SpawnerClient.publish(null); });

  const processNumbered = (pid: number) => {
    const channel = { isClosed: false, close() { channel.isClosed = true; } };
    const guest = { pid, launcher: { name: 'older' }, kill() {} };
    return { guest, channel, socketPath: `/tmp/${pid}`, described: { contractKeys: [], publicApiKeys: [], manifest: {} } };
  };

  const hostWith = (relaunch: (host: any) => Promise<void>) => {
    const host = Object.create(PluginHost.prototype) as any;
    const serving = processNumbered(89);
    Object.assign(host, {
      slug: 'swap-probe', manifest: {}, guest: serving.guest, channel: serving.channel, generation: serving,
      limits: { memoryMb: 256, timeoutMs: 30_000 },
      settings: { forPlugin: () => ({ memoryMb: 256, timeoutMs: 30_000 }), siteResourceLimits: () => ({}) },
      logger: { info() {}, warn() {}, error() {}, debug() {} },
      tokens: { revokeAll() {} }, proxy: { retarget() {} }, healthyTimer: null,
      stopping: false, restarting: false, lostDuringSwap: null,
      relaunch: vi.fn(() => relaunch(host)),
      restart: vi.fn(async () => undefined),
    });
    return host;
  };

  /** The switch happens, then the process that just took over is killed (during its per-site setup). */
  const replacementDies = async (host: any) => {
    host.adopt(processNumbered(305));
    host.exited(null, 'SIGKILL');
  };

  it('restarts it when an update ends with its new process already dead', async () => {
    const host = hostWith(replacementDies);

    await host.reload({ version: '2' });

    expect(host.restart).toHaveBeenCalledTimes(1);
    expect(host.restart).toHaveBeenCalledWith(expect.stringContaining('SIGKILL'));
  });

  it('restarts it when the old process dies and the new one does not start either', async () => {
    const host = hostWith(async (h) => { h.exited(null, 'SIGKILL'); throw new Error('onInit failed'); });

    await expect(host.reload({ version: '2' })).rejects.toThrow('onInit failed');

    expect(host.restart).toHaveBeenCalledTimes(1);
  });

  it('does not restart when the old process dies before the new one takes over', async () => {
    const host = hostWith(async (h) => { h.exited(null, 'SIGKILL'); h.adopt(processNumbered(305)); });

    await host.reload({ version: '2' });

    expect(host.restart).not.toHaveBeenCalled();
    expect(host.guest.pid).toBe(305);
  });

  it('restarts it after new isolation limits', async () => {
    const host = hostWith(replacementDies);

    await host.applySettings({ forPlugin: () => ({ memoryMb: 512, timeoutMs: 30_000 }), siteResourceLimits: () => ({}) });

    expect(host.restart).toHaveBeenCalledTimes(1);
  });

  it('restarts it after a move to a newer extension-host', async () => {
    SpawnerClient.publish({ name: 'newer' } as any);
    const host = hostWith(replacementDies);

    await host.moveToCurrentHost();

    expect(host.restart).toHaveBeenCalledTimes(1);
  });

  it('leaves a plugin that is being stopped alone', async () => {
    const host = hostWith(async (h) => { h.stopping = true; h.exited(null, 'SIGKILL'); });

    await host.reload({ version: '2' });

    expect(host.restart).not.toHaveBeenCalled();
  });
});
