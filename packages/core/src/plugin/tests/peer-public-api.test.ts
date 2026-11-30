import { afterEach, describe, expect, it } from 'vitest';
import { PluginsManagerResolver } from '@core/plugin/plugins-manager-resolver';
import { PersonalDataRegistry } from '@core/plugin/services/people/personal-data-registry';
import { PluginState } from '@core/plugin/services/enums/plugin-state.enum';

class Api {
  static list(): string[] { return ['a']; }
  static removeAbout(): string { return 'gone'; }
  static readAbout(): string { return 'data'; }
}

const plugins = new Map([['notes', {
  manifest: { slug: 'notes', namespace: 'example' }, state: PluginState.ACTIVE.value, publicAPI: Api,
}]]) as never;

describe('what another plugin sees of a public API', () => {
  afterEach(() => PersonalDataRegistry.clear());

  it('withholds the personal-data handlers from peers, and not from the platform', () => {
    const peer = new PluginsManagerResolver(plugins, true).resolve('example', 'notes') as any;
    // Declared AFTER the peer took hold of the API: it is withheld all the same.
    PersonalDataRegistry.register(
      { namespace: 'example', pluginSlug: 'notes', key: 'rows', label: 'Rows', fields: [], strategies: ['delete'],
        defaultStrategy: 'delete', methods: { export: 'readAbout', erase: 'removeAbout' } } as never,
      { exportSubject: async () => [], eraseSubject: async () => ({}) } as never,
    );

    expect(peer.list()).toEqual(['a']);
    expect(peer.removeAbout).toBeUndefined();
    expect(peer.readAbout).toBeUndefined();
    expect('removeAbout' in peer).toBe(false);
    // No other way in: not through descriptors, the key list, the prototype, or by replacing a member.
    expect(Object.getOwnPropertyDescriptor(peer, 'removeAbout')).toBeUndefined();
    expect(Object.getOwnPropertyNames(peer)).toContain('list');
    expect(Object.getOwnPropertyNames(peer)).not.toContain('removeAbout');
    expect(Object.getPrototypeOf(peer)).toBeNull();
    expect(peer.prototype).toBeUndefined();
    expect(() => { peer.list = () => []; }).toThrow(TypeError);
    expect((new PluginsManagerResolver(plugins).resolve('example', 'notes') as typeof Api).removeAbout()).toBe('gone');
  });
});
