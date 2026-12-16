import { describe, expect, it, vi } from 'vitest';
import { PluginHost } from '@core/plugin/host/plugin-host';

/**
 * The new process of an update died while the per-site data pass was still running in it. Its exit was
 * ignored because a replacement was under way, and nothing started it again: the plugin answered 503
 * until the api was restarted by hand.
 */
describe('a process that dies while it is taking over', () => {
  const hostWith = (dies: boolean) => {
    const host = Object.create(PluginHost.prototype) as any;
    const restart = vi.fn(async () => undefined);
    Object.assign(host, {
      slug: 'probe', guest: { pid: 1 }, channel: { isClosed: false }, restarting: false, stopping: false,
      settings: { forPlugin: () => ({ memoryMb: 256, timeoutMs: 1000 }) }, logger: { info() {}, warn() {}, error() {} },
      restart, relaunch: async () => { if (dies) host.guest = null; },
    });
    return { host, restart };
  };

  it('is restarted once the replacement is over', async () => {
    const { host, restart } = hostWith(true);
    await host.reload({ slug: 'probe' });
    expect(restart).toHaveBeenCalledOnce();
    expect(host.restarting).toBe(false);
  });

  it('leaves a replacement that survived alone', async () => {
    const { host, restart } = hostWith(false);
    await host.reload({ slug: 'probe' });
    expect(restart).not.toHaveBeenCalled();
  });
});
