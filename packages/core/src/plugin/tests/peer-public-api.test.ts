import { afterEach, describe, expect, it } from 'vitest';
import { PluginsManagerResolver } from '@core/plugin/plugins-manager-resolver';
import { PersonalDataRegistry } from '@core/plugin/services/people/personal-data-registry';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';
import { PeerPublicApi } from '@core/plugin/peer-public-api';
import { PluginHostPublicApi } from '@core/plugin/host/plugin-host-public-api';
import { PluginGuest } from '@core/plugin/host/plugin-guest';

class Api {
  static list(): string[] { return ['a']; }
  static removeAbout(): string { return 'gone'; }
  static readAbout(): string { return 'data'; }
}

const plugins = new Map([['notes', {
  manifest: { slug: 'notes', namespace: 'example' }, state: PluginState.ACTIVE.value, publicAPI: Api,
}]]) as never;

const declare = (pluginSlug: string) => PersonalDataRegistry.register(
  { namespace: 'example', pluginSlug, key: 'rows', label: 'Rows', fields: [], strategies: ['delete'],
    defaultStrategy: 'delete', methods: { export: 'readAbout', erase: 'removeAbout' } } as never,
  { exportSubject: async () => [], eraseSubject: async () => ({}) } as never,
);

describe('what another plugin sees of a public API', () => {
  afterEach(() => PersonalDataRegistry.clear());

  it('does the same for an isolated plugin and for handlers a base class holds', () => {
    declare('notes');
    class Extended extends Api {}
    const inherited = PeerPublicApi.of('notes', Extended) as any;
    expect(inherited.list()).toEqual(['a']);
    expect(inherited.removeAbout).toBeUndefined();

    const host = { describeResult: { publicApiKeys: ['list', 'removeAbout'] }, invoke: (call: any) => call.name };
    const isolated = PeerPublicApi.of('notes', PluginHostPublicApi.lazy(host)) as any;
    expect(isolated.list()).toBe('list');
    expect(isolated.removeAbout).toBeUndefined();
    expect(Object.keys(isolated)).toEqual(['list']);
    expect(PluginGuest.functionNames(isolated)).toEqual(['list']);
  });

  it('withholds the personal-data handlers from peers, and not from the platform', () => {
    const peer = new PluginsManagerResolver(plugins, true).resolve('example', 'notes') as any;
    const heldEarly = peer.removeAbout;
    // Declared AFTER the peer took hold of the API: it is withheld all the same.
    PersonalDataRegistry.register(
      { namespace: 'example', pluginSlug: 'notes', key: 'rows', label: 'Rows', fields: [], strategies: ['delete'],
        defaultStrategy: 'delete', methods: { export: 'readAbout', erase: 'removeAbout' } } as never,
      { exportSubject: async () => [], eraseSubject: async () => ({}) } as never,
    );

    expect(peer.list()).toEqual(['a']);
    expect(peer.removeAbout).toBeUndefined();
    expect(() => heldEarly()).toThrow(/not callable by another plugin/);
    expect(peer.readAbout).toBeUndefined();
    expect('removeAbout' in peer).toBe(false);
    // No other way in: not through descriptors, the key list, the prototype, or by replacing a member.
    expect(Object.getOwnPropertyDescriptor(peer, 'removeAbout')).toBeUndefined();
    expect(Object.getOwnPropertyNames(peer)).toContain('list');
    expect(Object.getOwnPropertyNames(peer)).not.toContain('removeAbout');
    expect(Object.getPrototypeOf(peer)).toBeNull();
    expect(peer.prototype).toBeUndefined();
    expect(() => { peer.list = () => []; }).toThrow(TypeError);
    for (const way of ['__proto__', 'constructor', '__lookupGetter__', 'valueOf', 'bind', 'call']) expect(peer[way]).toBeUndefined();
    expect((new PluginsManagerResolver(plugins).resolve('example', 'notes') as typeof Api).removeAbout()).toBe('gone');
  });
});
