import { afterEach, describe, expect, it, vi } from 'vitest';
import { LifecycleService } from '@core/plugin/services/runtime/lifecycle-service';
import { PluginRunRequirements } from '@core/plugin/services/runtime/plugin-run-requirements';
import { PluginHeldReason } from '@core/plugin/services/enums/plugin-held-reason.enum';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';

/** A copy that was handed over runs nothing without its key: held with the reason, never activated. */
describe('LifecycleService.enable — a handed-over plugin without its key', () => {
  afterEach(() => vi.restoreAllMocks());

  it('is held and says what is missing, even when enabling is forced', async () => {
    const plugin: any = { manifest: { slug: 'diary', version: '1.0.0' }, state: PluginState.INACTIVE, path: '/x' };
    vi.spyOn(PluginRunRequirements.prototype, 'missingKey').mockResolvedValue({ reason: PluginHeldReason.NEEDS_KEY, template: 'plugin-needs-key', message: 'no key' });
    const svc = new LifecycleService({ plugins: new Map([['diary', plugin]]), db: {} } as never, { markPluginHeld: vi.fn() } as never, { checkDependencies: () => [] } as never, {} as never, () => '1.0.0');
    await svc.enable('diary', { force: true });
    expect(plugin.state).toBe(PluginState.INACTIVE);
    expect(plugin.heldReason).toBe(PluginHeldReason.NEEDS_KEY);
    expect(plugin.heldDetail).toBe('no key');
  });
});
