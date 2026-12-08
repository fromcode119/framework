import { describe, expect, it } from 'vitest';
import { NativeRendererStatusText } from '@/app/settings/general/native-renderer-status-text';
import { NativeRendererTone } from '@/app/settings/general/enums/native-renderer-tone.enum';
import { NativeRendererView } from '@/app/settings/general/interfaces/native-renderer-view.interface';

/** The sentences beside the Renderer setting say what the storefront reported, and nothing it did not. */
describe('NativeRendererStatusText', () => {
  const time = (iso: string) => `at ${iso}`;
  const site = (overrides: Partial<NonNullable<NativeRendererView['site']>> = {}): NativeRendererView => ({
    processStartedAt: '2026-12-08T08:00:00.000Z',
    site: {
      mode: 'native', available: true, signature: 'example-theme@1.0.0', since: '2026-12-08T08:01:00.000Z', lastPageAt: '2026-12-08T09:00:00.000Z',
      problems: [], translationFailure: null, served: { native: 5, node: 1 },
      checks: { identical: 0, different: 0, notRendered: 0, failed: 0 }, lastDifferent: null,
      ...overrides,
    },
  });

  it('says native is not used, and lists what lyite.js cannot run, when the program has problems', () => {
    const problems = Array.from({ length: 10 }, (_, i) => `theme/entry.mjs:${i} Intl.NumberFormat is not implemented`);
    const status = NativeRendererStatusText.describe(site({ problems }), time);
    expect(status.verdict).toEqual({ tone: NativeRendererTone.WARNING, key: 'settings.general.nativeStatusRefused', vars: { count: 10 } });
    expect(status.problems).toHaveLength(NativeRendererStatusText.SHOWN_PROBLEMS);
    expect(status.moreProblems).toBe(10 - NativeRendererStatusText.SHOWN_PROBLEMS);
  });

  it('reports the pages each renderer drew when native serves the site', () => {
    const status = NativeRendererStatusText.describe(site(), time);
    expect(status.verdict).toEqual({ tone: NativeRendererTone.SUCCESS, key: 'settings.general.nativeStatusServing', vars: { native: 5, node: 1 } });
    expect(status.details).toEqual([]);
  });

  it('warns about a different page seen in compare mode, with where it differed', () => {
    const status = NativeRendererStatusText.describe(site({
      mode: 'compare',
      checks: { identical: 3, different: 1, notRendered: 1, failed: 1 },
      lastDifferent: { path: '/shop', where: 'html at character 120', at: '2026-12-08T08:30:00.000Z' },
    }), time);
    expect(status.verdict.key).toBe('settings.general.nativeStatusCanRun');
    expect(status.details).toEqual([
      { tone: NativeRendererTone.WARNING, key: 'settings.general.nativeStatusChecks', vars: { since: 'at 2026-12-08T08:01:00.000Z', identical: 3, different: 1, notRendered: 2 } },
      { tone: NativeRendererTone.WARNING, key: 'settings.general.nativeStatusLastDifferent', vars: { path: '/shop', where: 'html at character 120', when: 'at 2026-12-08T08:30:00.000Z' } },
    ]);
  });

  it('says why nothing is known instead of inventing a verdict', () => {
    expect(NativeRendererStatusText.describe(null, time).verdict.key).toBe('settings.general.nativeStatusLoading');
    expect(NativeRendererStatusText.describe({ error: 'timeout' }, time).verdict).toEqual({ tone: NativeRendererTone.DANGER, key: 'settings.general.nativeStatusUnavailable', vars: { reason: 'timeout' } });
    expect(NativeRendererStatusText.describe({ processStartedAt: 'x', site: null }, time).verdict.key).toBe('settings.general.nativeStatusNoPages');
    expect(NativeRendererStatusText.describe(site({ mode: 'node' }), time).verdict.key).toBe('settings.general.nativeStatusNodeOnly');
    expect(NativeRendererStatusText.describe(site({ problems: null }), time).verdict.key).toBe('settings.general.nativeStatusPreparing');
    expect(NativeRendererStatusText.describe(site({ problems: null, translationFailure: 'exit 1' }), time).verdict.tone).toBe(NativeRendererTone.DANGER);
  });
});
