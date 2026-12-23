import { renderHook } from '@testing-library/react';
import { ContextProviderI18nHooks } from '@react/context/context-provider-i18n-hooks';

/**
 * A console opened while the server restarted got no texts, asked for them once, and drew every plugin
 * screen as its keys (`privacy.admin.widgets.overdue.label`) until the reader reloaded the page.
 */
describe('ContextProviderI18nHooks — texts that failed to load', () => {
  afterEach(() => { vi.useRealTimers(); });

  const run = (setTranslations: ReturnType<typeof vi.fn>) => renderHook(() => ContextProviderI18nHooks.useI18nRuntime({
    api,
    locale: 'bg',
    translations: {},
    registeredTranslations: {},
    themeTranslations: {},
    loadedConfigPathsRef: { current: new Set<string>() },
    setTranslations,
    setRefreshVersion: vi.fn(),
    setSlots: vi.fn(),
    setOverrides: vi.fn(),
    setMenuItems: vi.fn(),
    setSecondaryPanel: vi.fn(),
    setCounterpart: vi.fn(),
    setCollections: vi.fn(),
  }));
  let api: { get: ReturnType<typeof vi.fn> };

  it('asks again until the server answers, then stops', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const get = vi.fn().mockRejectedValueOnce(new Error('502')).mockRejectedValueOnce(new Error('502')).mockResolvedValue({ a: 'А' });
    api = { get };
    const setTranslations = vi.fn();
    run(setTranslations);

    await vi.advanceTimersByTimeAsync(1000);
    expect(get).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(setTranslations).toHaveBeenCalledWith({ a: 'А' });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it('stops asking once the page is gone', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const get = vi.fn().mockRejectedValue(new Error('502'));
    api = { get };
    const { unmount } = run(vi.fn());
    await vi.advanceTimersByTimeAsync(0);
    unmount();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(get).toHaveBeenCalledTimes(1);
  });
});
