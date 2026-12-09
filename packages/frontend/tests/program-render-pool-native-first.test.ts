import { describe, expect, it, vi } from 'vitest';

const events: string[] = [];
const state = vi.hoisted(() => ({ translations: [] as Array<string | null>, outOfMemory: false, retired: [] as string[], hostRetired: true }));

vi.mock('@/lib/ssr/program/program-translation', () => ({
  ProgramTranslation: {
    programFor: vi.fn(async () => {
      events.push('translate');
      return state.translations.shift() ?? null;
    }),
    problemsOf: vi.fn(() => []),
    ranOutOfMemory: vi.fn(() => state.outOfMemory),
  },
}));
vi.mock('@/lib/ssr/theme-world-builder', () => ({ ThemeWorldBuilder: { pluginsWithServerBundle: () => [] } }));
vi.mock('@/lib/ssr/host/theme-render-host-pool', () => ({
  ThemeRenderHostPool: {
    leave: vi.fn(),
    retireSite: vi.fn(async (siteId: string) => {
      events.push('retire node host');
      state.retired.push(siteId);
      return state.hostRetired;
    }),
  },
}));
vi.mock('@/lib/ssr/program/program-render-host', () => ({
  ProgramRenderHost: class {
    isAlive = false;
    exited = new Promise<void>(() => undefined);
    constructor(readonly generation: { token: string }) {}
    async start(): Promise<boolean> {
      this.isAlive = true;
      return true;
    }
    async render(): Promise<Record<string, unknown>> {
      return { bodyHtml: '<p>native</p>' };
    }
    stop(): void {
      this.isAlive = false;
    }
  },
}));

import { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';
import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { ProgramRenderPool } from '@/lib/ssr/program/program-render-pool';

describe('ProgramRenderPool for a native site', () => {
  const settings = ThemeRenderSettings.from({});
  const request = { content: null, locale: 'en', requestPath: '/', prefetched: {} } as unknown as IThemeRenderRequest;
  const generation = (version: string) => ThemeSsrGeneration.from({ activeTheme: { slug: 'demo', version }, plugins: [{ slug: 'shop', version: '1' }] }, () => '');
  const render = (siteId: string, g: ThemeSsrGeneration, native: boolean) =>
    ProgramRenderPool.render({ generation: g, settings, frontendDir: '/frontend', request, siteId, refuseProblems: native });

  it('answers the first page from the program, so no Node world is started beside the translation', async () => {
    state.translations = ['/programs/a.json'];
    const markup = await render('first', generation('3.0.0'), true);
    expect(markup).not.toBeNull();
  });

  it('answers null at once when the site is not native', async () => {
    state.translations = ['/programs/b.json'];
    expect(await render('plain', generation('3.0.1'), false)).toBeNull();
  });

  it('retires the Node world and translates once more when the translation ran out of memory', async () => {
    events.length = 0;
    state.retired = [];
    state.outOfMemory = true;
    state.translations = [null, '/programs/c.json'];
    const markup = await render('large', generation('3.0.2'), true);
    expect(events).toEqual(['translate', 'retire node host', 'translate']);
    expect(state.retired).toEqual(['large']);
    expect(markup).not.toBeNull();
  });

  it('stays on Node when the second try fails too, and tries no third time', async () => {
    events.length = 0;
    state.outOfMemory = true;
    state.translations = [null, null, '/programs/d.json'];
    const markup = await render('stuck', generation('3.0.3'), true);
    expect(markup).toBeNull();
    expect(events).toEqual(['translate', 'retire node host', 'translate']);
  });

  it('does not retire anything when no Node world of the site was resident', async () => {
    events.length = 0;
    state.outOfMemory = true;
    state.hostRetired = false;
    state.translations = [null, '/programs/e.json'];
    const markup = await render('bare', generation('3.0.4'), true);
    expect(markup).toBeNull();
    expect(events).toEqual(['translate', 'retire node host']);
    state.hostRetired = true;
  });
});
