import { describe, expect, it, vi } from 'vitest';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { LifecycleService } from '@core/plugin/services/runtime/lifecycle-service';

/** A plugin's first `onEnable` writes its starting rows, so its tables have to stand before it runs. */
describe('turning a plugin on for the first time', () => {
  it('creates its tables before its onEnable runs', async () => {
    const order: string[] = [];
    const plugin: any = {
      manifest: { slug: 'shop', version: '1.0.0' },
      state: PluginState.INACTIVE,
      // A plugin in its own process declares its collections only once that process runs its `onInit`.
      startBeforeEnable: async () => { order.push('onInit'); },
      onEnable: async () => { order.push('onEnable'); },
    };
    const svc: any = new LifecycleService(
      { plugins: new Map([['shop', plugin]]), db: {}, createContext: () => ({}) } as any, {} as never, {} as never, {} as never, () => '1.0.0',
    );
    svc.requirements = { obstacle: async () => null };
    svc.approval = { ensureApproved: async () => undefined };
    svc.registry = { savePluginState: vi.fn(), clearPluginHeld: vi.fn(), writeLog: vi.fn() };
    svc.activation = {
      syncPluginCollections: async () => { order.push('tables'); },
      autoDiscoverCollections: async () => undefined,
      runSeeds: async () => undefined,
      materializeDefaultPages: async () => undefined,
    };

    await svc.enable('shop', { force: true });

    expect(order.slice(0, 3)).toEqual(['onInit', 'tables', 'onEnable']);
    expect(plugin.state).toBe(PluginState.ACTIVE);
  });
});
