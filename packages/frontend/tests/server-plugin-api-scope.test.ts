import { describe, it, expect, beforeAll } from 'vitest';
import { ContextBridge } from '@fromcode119/react/context-bridge';
import { ThemeServerRegistry } from '@/lib/ssr/theme-server-registry';
import { ServerPluginApiScope } from '@/lib/ssr/server-plugin-api-scope';

/**
 * The regression this guards: on the server the static bridge had no plugin API lookup, so a plugin asking
 * `ContextBridge.hasPluginApi` for another plugin's API (money formatting) got nothing and rendered its fallback,
 * and the browser re-rendered the same price in the other plugin's format after hydration.
 */
describe('ServerPluginApiScope', () => {
  beforeAll(() => {
    ThemeServerRegistry.install(ContextBridge, {});
  });

  it('answers the static bridge from the render in progress, and only during it', () => {
    const asked: string[] = [];
    const api = { formatMoney: () => 'formatted' };
    const lookup = {
      getPluginApi: (namespace: string, slug: string) => { asked.push(`${namespace}:${slug}`); return slug === 'money' ? api : undefined; },
      hasPluginApi: (namespace: string, slug: string) => { asked.push(`${namespace}:${slug}`); return slug === 'money'; },
    };
    expect(ContextBridge.hasPluginApi('org.example', 'money')).toBe(false);
    const seen = ServerPluginApiScope.run(lookup, () => [ContextBridge.hasPluginApi('org.example', 'money'), ContextBridge.getPluginApi('org.example', 'money'), ContextBridge.hasPluginApi('org.example', 'other')]);
    expect(seen).toEqual([true, api, false]);
    expect(asked).toEqual(['org.example:money', 'org.example:money', 'org.example:other']);
    expect(ContextBridge.getPluginApi('org.example', 'money')).toBeUndefined();
  });

  it('restores the previous scope when the render throws', () => {
    const lookup = { getPluginApi: () => 1, hasPluginApi: () => true };
    expect(() => ServerPluginApiScope.run(lookup, () => { throw new Error('boom'); })).toThrow('boom');
    expect(ContextBridge.hasPluginApi('org.example', 'money')).toBe(false);
  });
});
