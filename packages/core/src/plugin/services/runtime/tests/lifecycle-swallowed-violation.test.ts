import { describe, expect, it, vi } from 'vitest';
import { LifecycleService } from '@core/plugin/services/runtime/lifecycle-service';
import { PluginSiteDataReplay } from '@core/plugin/tenant/plugin-site-data-replay';

/** A plugin that catches the refusal of an undeclared capability in onInit still does not start. */
describe('a capability violation the plugin swallows while starting', () => {
  it('fails the start anyway, so the rollback path takes over', async () => {
    vi.spyOn(PluginSiteDataReplay, 'run').mockResolvedValue(undefined as never);
    // What the context does on a refused member while the plugin starts; the plugin then catches the error.
    const plugin: any = { manifest: { slug: 'shop', version: '1.0.1' } };
    plugin.onInit = async () => { plugin.securityViolation = 'email'; };
    const svc = new LifecycleService({ plugins: new Map(), db: {} } as any, {} as never, {} as never, {} as never, () => '1.0.0');
    await expect((svc as any).runRegistrationHooks(plugin, {}, { isFreshInstall: false })).rejects.toThrow('Security Violation: Missing "email" capability.');
    expect(plugin.securityViolation).toBeUndefined();
  });
});
