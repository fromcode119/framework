import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { ContextProviderI18nHooks } from '@react/context/context-provider-i18n-hooks';
import { ContextProviderSlotRegistrationHooks } from '@react/context/context-provider-slot-registration-hooks';

/**
 * An extension's bundle registers once, when the browser evaluates it. Refreshing the extension list
 * used to clear every slot, so all cards and screens stayed missing until the page was reloaded.
 */
describe('refreshing the extension list', () => {
  const run = () => renderHook(() => {
    const [slots, setSlots] = React.useState<Record<string, any[]>>({});
    const [overrides, setOverrides] = React.useState<Record<string, any>>({});
    const noop = vi.fn();
    const registration = ContextProviderSlotRegistrationHooks.useSlotRegistration({
      setSlots, setOverrides, setPlugins: noop, setCollections: noop, setFieldComponents: noop, setMenuItems: noop,
      setSettings: noop, setThemeLayouts: noop, setThemeStyleVariants: noop, setThemeVariables: noop,
    });
    const i18n = ContextProviderI18nHooks.useI18nRuntime({
      api: { get: async () => ({}) }, locale: 'en', translations: {}, registeredTranslations: {}, themeTranslations: {},
      loadedConfigPathsRef: { current: new Set<string>() }, setTranslations: noop, setRefreshVersion: noop,
      setMenuItems: noop, setSecondaryPanel: noop, setCollections: noop,
    });
    return { slots, overrides, ...registration, triggerRefresh: i18n.triggerRefresh };
  });

  it('keeps what active extensions registered and drops only what belongs to one that left', () => {
    const { result } = run();
    act(() => {
      result.current.registerPlugins([{ slug: 'a' }, { slug: 'b' }]);
      result.current.registerSlotComponent('dashboard', () => null, 'a');
      result.current.registerSlotComponent('dashboard', () => null, 'b');
      result.current.registerOverride('Header', () => null, 'b');
    });
    act(() => { result.current.triggerRefresh(); });
    expect(result.current.slots.dashboard.map((item) => item.pluginSlug)).toEqual(['a', 'b']);

    act(() => { result.current.registerPlugins([{ slug: 'a' }]); });
    expect(result.current.slots.dashboard.map((item) => item.pluginSlug)).toEqual(['a']);
    expect(result.current.overrides).toEqual({});
  });
});
