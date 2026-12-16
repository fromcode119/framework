import { describe, expect, it, vi } from 'vitest';
import { HookManager } from '@core/hooks/hook-manager';
import { PluginHost } from '@core/plugin/host/plugin-host';
import { PluginInvocationTokens } from '@core/plugin/host/plugin-invocation-tokens';
import { PluginGuestRegistrar } from '@core/plugin/host/registrations/plugin-guest-registrar';
import { PluginGuestRemote } from '@core/plugin/host/plugin-guest-remote';
import { PluginChannelMessage } from '@core/plugin/host/enums/plugin-channel-message.enum';
import { PluginSiteDataContext } from '@core/plugin/tenant/plugin-site-data-context';
import { PluginManagerApi } from '@core/plugin/plugin-manager-api';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';

/**
 * A provider plugin registers its provider with a parent plugin (PluginPeerRegistration): at boot, and
 * again on `plugins:ready`. After the parent's process was replaced (an update), the parent's type was
 * registered afresh — empty — and the provider's re-registration landed while the parent's per-site
 * replay of `onInit` was running. The host suppressed EVERY registration during that replay, so the
 * provider never reached the host registry and checkout answered "provider is not registered" until
 * somebody restarted the provider plugin. Turning the provider off and on did not help either: enabling
 * runs `onEnable` only, and nothing asked it to register again.
 */
describe('a peer re-registering with a plugin whose process was replaced', () => {
  const REGISTER = String(PluginChannelMessage.REGISTER.value);
  const declaration = (token?: string) => ({ kind: 'declaration', steps: [{ name: 'integrations' }, { name: 'registerProvider', args: ['payment_gateway', { key: 'card' }] }], ...(token ? { token } : {}) });

  const hostDuringReplay = () => {
    const applied: unknown[] = [];
    const host = Object.create(PluginHost.prototype) as any;
    const context = {} as any;
    const siteView = PluginSiteDataContext.wrap(context);
    Object.assign(host, {
      slug: 'parent', context: siteView, generation: null, tokens: new PluginInvocationTokens(),
      registrations: { apply: async (_ctx: unknown, registration: unknown) => { applied.push(registration); return undefined; } },
    });
    // The per-site replay's own onInit invocation, and a peer's call landing while it runs.
    const replayToken = host.tokens.mint('lifecycle', undefined, true);
    const peerCallToken = host.tokens.mint('public-api', undefined);
    return { host, applied, replayToken, peerCallToken };
  };

  it('applies a registration another invocation made while the per-site replay runs', async () => {
    const { host, applied, peerCallToken } = hostDuringReplay();
    const answer = await host.serve(REGISTER, declaration(peerCallToken));
    expect(answer).toBe(true);
    expect(applied).toHaveLength(1);
  });

  it('still suppresses what the replay itself registers, and anything that carries no live token', async () => {
    const { host, applied, replayToken } = hostDuringReplay();
    expect(await host.serve(REGISTER, declaration(replayToken))).toBe(PluginGuestRegistrar.SUPPRESSED);
    expect(await host.serve(REGISTER, declaration())).toBe(PluginGuestRegistrar.SUPPRESSED);
    expect(await host.serve(REGISTER, declaration('lifecycle:revoked'))).toBe(PluginGuestRegistrar.SUPPRESSED);
    expect(applied).toEqual([]);
  });

  it('marks only the per-site replay of onInit as one', () => {
    const tokens = new PluginInvocationTokens();
    expect(tokens.isSiteDataPass(tokens.mint('lifecycle', undefined, true))).toBe(true);
    expect(tokens.isSiteDataPass(tokens.mint('public-api', undefined))).toBe(false);
    expect(tokens.isSiteDataPass('nothing-minted')).toBeNull();
    expect(tokens.isSiteDataPass(undefined)).toBeNull();
  });

  it('the plugin process sends the invocation it registered in, and keeps the record without it', async () => {
    const sent: any[] = [];
    const registrar = new PluginGuestRegistrar({ request: async (_type: string, payload: unknown) => { sent.push(payload); return true; } } as any);
    await PluginGuestRemote.invocation.run({ token: 'public-api:abc', tenantId: null }, () => registrar.send(declaration() as any));
    await registrar.send({ kind: 'hook', event: 'plugins:ready', handlerId: 'hook:1' });
    expect(sent[0].token).toBe('public-api:abc');
    expect(sent[1].token).toBeUndefined();
    expect(registrar.snapshot().every((registration) => registration.token === undefined)).toBe(true);
  });

  it('says plugins:ready again when a plugin is turned on, so it registers with its peers once more', async () => {
    const manager: any = Object.create(PluginManagerApi.prototype);
    const plugin: any = { manifest: { slug: 'provider' }, state: PluginState.INACTIVE };
    manager.plugins = new Map([['provider', plugin], ['parent', { manifest: { slug: 'parent' }, state: PluginState.ACTIVE }]]);
    manager.hooks = new HookManager();
    manager.lifecycle = { enable: vi.fn(async () => { plugin.state = PluginState.ACTIVE; }) };
    const heard: any[] = [];
    manager.hooks.on('plugins:ready', (payload: unknown) => { heard.push(payload); });

    await manager.enable('provider');
    await manager.enable('provider');
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(heard).toEqual([{ plugins: ['provider', 'parent'], enabled: 'provider' }]);
  });
});
