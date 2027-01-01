import { renderHook, act } from '@testing-library/react';
import { useState } from 'react';
import { ContextProviderI18nHooks } from '@react/context/context-provider-i18n-hooks';

/**
 * A console opened right after an update was answered before every extension had started: a good answer
 * without their texts, which was taken as the whole, so their cards printed keys until a reload.
 */
describe('ContextProviderI18nHooks — an extension whose texts are not there yet', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const open = (get: ReturnType<typeof vi.fn>, activeExtensions?: string[]) => {
    const api = { get };
    const shared = {
      api, registeredTranslations: { bg: { letters: { own: 'Свой текст' } } }, themeTranslations: {}, loadedConfigPathsRef: { current: new Set<string>() },
      setRefreshVersion: vi.fn(), setMenuItems: vi.fn(), setSecondaryPanel: vi.fn(), setCollections: vi.fn(), locale: 'bg', activeExtensions,
    };
    return renderHook(() => {
      const [translations, setTranslations] = useState<Record<string, any>>({});
      return ContextProviderI18nHooks.useI18nRuntime({ ...shared, translations, setTranslations }).t('letters.title');
    });
  };
  const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it('asks again and shows no key meanwhile', async () => {
    const get = vi.fn().mockResolvedValueOnce({ other: {} }).mockResolvedValue({ other: {}, letters: { title: 'Писма' } });
    const { result } = open(get, ['letters']);
    await pass(0);
    expect(result.current).toBe('');
    await pass(1000);
    expect(result.current).toBe('Писма');
    expect(get.mock.calls[1][1]).toMatchObject({ noDedupe: true });
    await pass(600_000);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('stops after a while and shows the key of an extension that has no texts', async () => {
    const get = vi.fn().mockImplementation(async () => ({}));
    const { result } = open(get, ['letters']);
    for (let round = 0; round < 40; round += 1) await pass(30_000);
    expect(result.current).toBe('letters.title');
    expect(get).toHaveBeenCalledTimes(13);
  });

  it('asks once for what no active extension answers for', async () => {
    const get = vi.fn().mockResolvedValue({});
    const { result } = open(get, ['other']);
    await pass(600_000);
    expect(result.current).toBe('letters.title');
    expect(get).toHaveBeenCalledTimes(1);
  });
});
