import { afterEach, describe, expect, it, vi } from 'vitest';
import { HookManager } from '@core/hooks/hook-manager';
import { PluginHost } from '@core/plugin/host/plugin-host';
import { PluginInvocationTokens } from '@core/plugin/host/plugin-invocation-tokens';
import { PluginGuestGeneration } from '@core/plugin/host/generations/plugin-guest-generation';
import { PluginChannelMessage } from '@core/plugin/host/enums/plugin-channel-message.enum';
import { PluginSiteDataContext } from '@core/plugin/tenant/plugin-site-data-context';
import { PluginSiteDataReplay } from '@core/plugin/tenant/plugin-site-data-replay';
import { MiddlewareManager } from '@core/plugin/services/runtime/middleware-manager';
import { SpawnerClient } from '@core/process/spawner-client';

/**
 * A plugin update landed while the plugin's process was still finishing a move to a newer extension-host:
 * its per-site data pass was running, with the host's context swapped for a view that ignores
 * registrations. The updated process's `onInit` was taken for part of that pass, all it registered was
 * dropped, and its collections were then pruned as retired: pages showed `{"bg":"…"}` for every
 * name until the process was restarted.
 */
describe('a process replaced while a per-site data pass runs', () => {
  afterEach(() => { SpawnerClient.publish(null); vi.restoreAllMocks(); });

  const collection = { slug: 'fcp_shop_products' };

  const setup = () => {
    const manager: any = {
      hooks: new HookManager(), plugins: new Map([['shop', { manifest: { slug: 'shop' }, onInit: async () => undefined }]]), db: {},
      middlewares: new MiddlewareManager(), scheduler: { unregister: async () => undefined },
      registeredCollections: new Map([['fcp_shop_products', { collection, pluginSlug: 'shop' }]]),
    };
    const own = { api: {}, collections: { register() {} }, hooks: { on() {}, off() {} } } as any;
    const host = Object.create(PluginHost.prototype) as any;
    const appliedOn: unknown[] = [];
    let launched = 0;
    const current = { isClosed: false, pendingCount: 0 };
    Object.assign(host, {
      slug: 'shop', manager, context: own, guest: { pid: 1, launcher: { name: 'older' }, kill() {} }, channel: current,
      generation: { channel: current, retireAfter: async () => undefined }, tokens: new PluginInvocationTokens(),
      logger: { info() {}, warn() {}, error() {}, debug() {} }, wasEnabled: false, restarts: 0, stopping: false, restarting: false, healthyTimer: null,
      manifest: {}, limits: { timeoutMs: 1000, memoryMb: 256 }, settings: { forPlugin: () => ({ timeoutMs: 1000, memoryMb: 256 }) },
      registrations: {
        resetForRestart() {}, droppedTasks: () => [],
        apply: async (context: unknown) => { appliedOn.push(context); manager.hooks.emit('collection:registered', { pluginSlug: 'shop', collection }); },
      },
      proxy: { retarget() {}, inFlight: () => 0 }, callbacks: { revive: (value: unknown) => value },
      peers: () => ({}), enabledPlugins: () => [], rememberPeerSignature() {}, defaultLocaleFor: () => '',
      launchGeneration: async () => {
        launched += 1;
        const guest = { pid: 100 + launched, socketDir: `/tmp/shop.${launched}`, launcher: { name: 'newer' }, kill() {} };
        const generation: PluginGuestGeneration = new PluginGuestGeneration(1 + launched, guest as any, {
          isClosed: false, pendingCount: 0, close() {},
          // The plugin's `onInit` in that process: it registers its collection.
          request: async (_type: string, invocation: any) => {
            await host.serve(String(PluginChannelMessage.REGISTER.value), { kind: 'declaration', steps: [], token: invocation.token }, generation);
          },
        } as any);
        generation.described = { contractKeys: [], publicApiKeys: [], manifest: {} } as any;
        return generation;
      },
    });
    return { host, own, manager, appliedOn, launched: () => launched };
  };
  const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

  it('keeps what the new process registers, on the plugin\'s own context', async () => {
    const { host, own, manager, appliedOn } = setup();
    vi.spyOn(PluginSiteDataReplay, 'run').mockResolvedValue(undefined);
    host.context = PluginSiteDataContext.wrap(own); // a boot's or another swap's per-site pass is running

    await host.reload({});
    await settle();

    expect([...manager.registeredCollections.keys()]).toEqual(['fcp_shop_products']);
    expect(appliedOn).toHaveLength(1);
    expect(appliedOn[0]).toBe(own);
    expect(host.context).toBe(own);
  });

  it('starts an update only after the move in progress has finished its per-site pass', async () => {
    const { host, own, manager, launched } = setup();
    SpawnerClient.publish({ name: 'newer' } as any);
    let finishPass: () => void = () => undefined;
    vi.spyOn(PluginSiteDataReplay, 'run').mockImplementationOnce(async () => {
      host.context = PluginSiteDataContext.wrap(own);
      await new Promise<void>((resolve) => { finishPass = resolve; });
    }).mockResolvedValue(undefined);

    const move = host.moveToCurrentHost();
    await settle();
    const update = host.reload({});
    await settle();
    const launchedDuringPass = launched();

    finishPass();
    expect(await move).toBe(true);
    await update;
    await settle();

    expect([...manager.registeredCollections.keys()]).toEqual(['fcp_shop_products']);
    expect(launchedDuringPass).toBe(1);
    expect(launched()).toBe(2);
    expect(host.guest.pid).toBe(102);
    expect(host.restarting).toBe(false);
  });

  it('runs a swap that waited for one that failed', async () => {
    const { host, launched } = setup();
    vi.spyOn(PluginSiteDataReplay, 'run').mockResolvedValue(undefined);
    const launch = host.launchGeneration;
    host.launchGeneration = async () => { host.launchGeneration = launch; throw new Error('no memory'); };
    host.abandonOldCode = () => undefined;

    const first = host.reload({});
    const second = host.reload({});
    await expect(first).rejects.toThrow('no memory');
    await second;

    expect(launched()).toBe(1);
  });

  it('does not bring back a plugin stopped while its new process was initialising', async () => {
    const { host } = setup();
    vi.spyOn(PluginSiteDataReplay, 'run').mockResolvedValue(undefined);
    const launch = host.launchGeneration;
    let retired = 0;
    host.launchGeneration = async () => {
      const next = await launch();
      next.retire = async () => { retired += 1; };
      Object.assign(host, { stopping: true, guest: null, channel: null, generation: null });
      return next;
    };

    await expect(host.reload({})).rejects.toThrow('was stopped');
    expect(retired).toBe(1);
    expect(host.guest).toBeNull();
  });
});
