import { describe, expect, it, vi } from 'vitest';
import { PluginGuestContextFactory } from '@core/plugin/host/plugin-guest-context-factory';
import { PluginEventsCapabilities } from '@core/plugin/context/plugin-events-capabilities';
import { CapabilityProviderRegistry } from '@core/plugin/capabilities/capability-provider-registry';

/**
 * Reading the providers of a capability from an ISOLATED plugin.
 *
 * `all`/`one` are synchronous and an isolated plugin's process holds no registry, so they throw there.
 * `list` is the same read for every plugin: in-process it reads the registry, isolated it asks the api —
 * which walks to the plugin's own in-process `list`.
 */
describe('context.capabilities.list', () => {
  it('isolated: asks the api for the providers', async () => {
    const providers = [{ capability: 'limit', slug: 'a', id: 'x' }];
    const remote = { call: vi.fn(async () => providers) };
    const factory = Object.create(PluginGuestContextFactory.prototype);
    Object.assign(factory, { remote });
    const capabilities = (factory as any).capabilities({ declare: vi.fn() });

    await expect(capabilities.list('limit')).resolves.toEqual(providers);
    expect(remote.call).toHaveBeenCalledWith('context', [{ name: 'capabilities' }, { name: 'list', args: ['limit'] }]);
    expect(() => capabilities.all('limit')).toThrow(/use context\.capabilities\.list/);
  });

  it('isolated: a provider is declared, so an api that takes the process over is told it again', async () => {
    const remote = { call: vi.fn() };
    const declare = vi.fn(async () => true);
    const factory = Object.create(PluginGuestContextFactory.prototype);
    Object.assign(factory, { remote });
    (factory as any).capabilities({ declare }).provide('limit', { id: 'x', label: 'X' });

    expect(declare).toHaveBeenCalledWith('capabilities', 'provide', ['limit', { id: 'x', label: 'X' }]);
    expect(remote.call).not.toHaveBeenCalled();
  });

  it('in-process: reads the registry, the same as all', async () => {
    const providers = [{ capability: 'limit', slug: 'a', id: 'x' }];
    vi.spyOn(CapabilityProviderRegistry, 'providersOf').mockReturnValue(providers as any);
    const security = { hasCapability: () => true, handleViolation: () => undefined };
    const logger: any = { warn: () => undefined, info: () => undefined, error: () => undefined, debug: () => undefined };
    const { capabilities } = PluginEventsCapabilities.build({ manifest: { slug: 'b', namespace: 'n' } } as any, {} as any, security, logger, () => undefined, () => undefined);
    await expect(capabilities.list('limit')).resolves.toEqual(providers);
  });
});
