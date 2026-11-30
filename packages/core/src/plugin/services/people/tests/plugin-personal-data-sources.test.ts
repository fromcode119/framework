import { afterEach, describe, expect, it, vi } from 'vitest';
import { PluginPersonalDataSources } from '@core/plugin/services/people/plugin-personal-data-sources';
import { PersonalDataRegistry } from '@core/plugin/services/people/personal-data-registry';

const descriptor = (pluginSlug: string) => ({
  namespace: 'example', pluginSlug, key: 'rows', label: 'Rows', fields: [], strategies: ['delete'],
  defaultStrategy: 'delete', methods: { export: 'readAbout', erase: 'removeAbout' },
}) as never;
const of = (slug: string) => new PluginPersonalDataSources({ manifest: { slug, namespace: 'example' } } as never, { plugins: new Map() } as never);

describe('a plugin and the personal-data registry', () => {
  afterEach(() => { PersonalDataRegistry.clear(); vi.restoreAllMocks(); });

  it('declares and withdraws its own datasets only', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(of('notes').register(descriptor('notes'))).toBe(true);

    expect(of('other').register(descriptor('notes'))).toBe(false);
    of('other').unregister('notes');
    expect(PersonalDataRegistry.get('notes:rows')).toBeDefined();

    of('notes').unregister('notes');
    expect(PersonalDataRegistry.get('notes:rows')).toBeUndefined();
  });
});
