import { describe, expect, it, vi } from 'vitest';
import { ContextSecurityProxy } from '@core/plugin/context/utils';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';

const logger = { error: vi.fn(), warn: vi.fn() } as any;

function helpers(approvedCapabilities: string[], state: PluginState = PluginState.ACTIVE) {
  const manager = { audit: { logAction: vi.fn() }, disableWithError: vi.fn() } as any;
  const plugin = { manifest: { slug: 'demo', capabilities: ['database', 'integration:extra'] }, approvedCapabilities, state } as any;
  return { manager, security: ContextSecurityProxy.createSecurityHelpers(plugin, manager, logger) };
}

describe('ContextSecurityProxy.handleViolation', () => {
  it('refuses a held plugin without marking it as failed, so its hold stays visible', () => {
    const { manager, security } = helpers(['database']);
    expect(security.hasCapability('database:read')).toBe(false);
    expect(() => security.handleViolation('database:read')).toThrow('waiting for approval');
    expect(manager.disableWithError).not.toHaveBeenCalled();
  });

  it('still disables an approved plugin that uses a capability it never declared', () => {
    const { manager, security } = helpers(['database', 'integration:extra']);
    expect(() => security.handleViolation('database:raw')).toThrow('Security Violation');
    expect(manager.disableWithError).toHaveBeenCalledWith('demo', 'Security Violation: Missing "database:raw" capability.');
  });

  it('only refuses a plugin that is still starting: its failed start rolls it back, it is not stopped as well', () => {
    const { manager, security } = helpers(['database', 'integration:extra'], PluginState.INACTIVE);
    expect(() => security.handleViolation('email')).toThrow('Security Violation: Missing "email" capability.');
    expect(manager.audit.logAction).toHaveBeenCalledWith('demo', 'Capability Check', 'email', 'violation');
    expect(manager.disableWithError).not.toHaveBeenCalled();
  });

  it('records the violation of a starting plugin, so catching the refusal does not let it start', () => {
    const plugin = { manifest: { slug: 'demo', capabilities: [] }, approvedCapabilities: [], state: PluginState.INACTIVE } as any;
    const security = ContextSecurityProxy.createSecurityHelpers(plugin, { audit: { logAction: vi.fn() }, disableWithError: vi.fn() } as any, logger);
    try { security.handleViolation('email'); } catch { /* the plugin swallows it */ }
    expect(plugin.securityViolation).toBe('email');
  });
});
