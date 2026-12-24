import { describe, expect, it } from 'vitest';
import { ConfigPatch } from '@ai/api/forge/tools/config-patch';

/** What a person approves for an extension's configuration is exactly what is stored. */
describe('a change to a configuration', () => {
  const current = { theme: { color: 'red', size: 2 }, key: 'keep' };

  it('stores what it shows, also for a value named by its path', () => {
    expect(ConfigPatch.of(current, { config: { 'theme.color': 'blue' } })).toEqual({
      nextConfig: { theme: { color: 'blue', size: 2 }, key: 'keep' },
      changedFields: [{ field: 'theme.color', before: 'red', after: 'blue' }],
    });
  });

  it('refuses to replace the whole, which would drop settings nobody named', () => {
    expect(() => ConfigPatch.of(current, { config: { key: 'x' }, merge: false })).toThrow('cannot be replaced');
  });
});
