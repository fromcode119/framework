import { ProgramNativeReport } from '@fromcode119/document-plan';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  renderer: 'native',
  problems: null as string[] | null,
  nativeMarkup: null as unknown,
  nodeMarkup: { from: 'node' } as unknown,
}));

vi.mock('../../document-plan/src/resolution/frontend-config-cache', () => ({
  FrontendConfigCache: { read: async () => ({ site: { id: 'site-1' }, activeTheme: { slug: 'example-theme', version: '1.0.0' }, plugins: [], publicSettings: { ssr_renderer: state.renderer } }) },
}));
vi.mock('../../document-plan/src/plan/frontend-translations-cache', () => ({ FrontendTranslationsCache: { read: async () => ({}) } }));
vi.mock('../../document-plan/src/plan/theme/theme-prefetch-request-cache', () => ({ ThemePrefetchRequestCache: { read: async () => ({}) } }));
vi.mock('../../document-plan/src/plan/theme/page-doc-prefetch-request-cache', () => ({ PageDocPrefetchRequestCache: { read: async () => ({}) } }));
vi.mock('@fromcode119/document-plan', async (importActual) => ({ ...(await importActual<Record<string, unknown>>()), ServerApiPaths: { buildPublicApiBaseUrl: () => 'http://api.test' } }));
vi.mock('../../document-plan/src/plan/ssr/template/template-render-host', () => ({ TemplateRenderHost: { available: () => false, themeHasTemplates: () => false } }));
vi.mock('@/lib/ssr/host/theme-render-host', () => ({ ThemeRenderHost: { available: () => true, GUEST_MAIN: 'guest' } }));
vi.mock('@/lib/ssr/host/theme-render-host-pool', () => ({ ThemeRenderHostPool: { render: vi.fn(async () => state.nodeMarkup), leave: vi.fn() } }));
vi.mock('@/lib/ssr/program/program-render-host', () => ({ ProgramRenderHost: { available: () => true } }));
vi.mock('@/lib/ssr/program/program-render-pool', () => ({ ProgramRenderPool: { render: vi.fn(async () => state.nativeMarkup) } }));
vi.mock('../../document-plan/src/plan/ssr/program/program-translation', () => ({ ProgramTranslation: { problemsOf: () => state.problems } }));

import { ThemeServerRenderer } from '@/lib/ssr/theme-server-renderer';
import { ThemeRenderHostPool } from '@/lib/ssr/host/theme-render-host-pool';
import { ProgramRenderPool } from '@/lib/ssr/program/program-render-pool';

/**
 * A site set to Native is drawn by the native renderer only when lyite.js can run all of its program. A
 * program with a part it cannot run (a missing built-in) could draw a page that differs from Node's with
 * nobody noticing, so Node draws the site and the console says why.
 */
describe('ThemeServerRenderer in native mode', () => {
  const render = () => ThemeServerRenderer.render({ content: null, locale: 'en', contentClassName: '', requestPath: '/', contentStyle: null });

  beforeEach(() => {
    vi.mocked(ProgramRenderPool.render).mockClear();
    vi.mocked(ThemeRenderHostPool.render).mockClear();
    state.renderer = 'native';
    state.nativeMarkup = { from: 'native' };
  });

  it('serves the native page when the program has no problems', async () => {
    state.problems = [];
    expect(await render()).toEqual({ from: 'native' });
    expect(ThemeRenderHostPool.render).not.toHaveBeenCalled();
  });

  it('keeps the site on Node when the program has parts lyite.js cannot run', async () => {
    state.problems = ['Intl.NumberFormat is not implemented (theme/ui-ssr/entry.mjs:90)'];
    const before = ProgramNativeReport.recordOf('site-1')?.served.node ?? 0;
    expect(await render()).toEqual({ from: 'node' });
    expect(ProgramRenderPool.render).not.toHaveBeenCalled();
    expect(ProgramNativeReport.recordOf('site-1')?.served.node).toBe(before + 1);
  });

  it('asks for the program while its problems are not known yet, and translates it without starting it', async () => {
    state.problems = null;
    state.nativeMarkup = null;
    expect(await render()).toEqual({ from: 'node' });
    expect(vi.mocked(ProgramRenderPool.render).mock.calls[0][0].refuseProblems).toBe(true);
  });
});
