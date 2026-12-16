import { describe, expect, it } from 'vitest';
import { PluginGuestUse } from '@core/plugin/host/memory/plugin-guest-use';
import { PluginHostState } from '@core/plugin/host/plugin-host-state';

describe('PluginGuestUse', () => {
  it.each(['public-api', 'gate', 'mcp-tool', 'canonical-path', 'callback', 'a-kind-added-later'])('%s is use', (kind) => {
    expect(PluginGuestUse.isUse({ kind })).toBe(true);
  });
  it.each(['lifecycle', 'scheduler', 'tenants', 'job'])('%s is the plugin\'s own work', (kind) => {
    expect(PluginGuestUse.isUse({ kind })).toBe(false);
  });
  it('an event is use, unless it only says that plugins have started', () => {
    expect(PluginGuestUse.isUse({ kind: 'hook', args: [{}, 'page:render'] })).toBe(true);
    expect(PluginGuestUse.isUse({ kind: 'hook', args: [{}, PluginHostState.PLUGINS_READY_EVENT] })).toBe(false);
  });
});
