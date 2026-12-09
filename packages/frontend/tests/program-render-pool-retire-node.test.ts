import { describe, expect, it, vi } from 'vitest';

const left: Array<[string, string]> = [];

vi.mock('@/lib/ssr/program/program-translation', () => ({
  ProgramTranslation: { programFor: vi.fn(async () => '/programs/program.json'), problemsOf: vi.fn(() => []) },
}));
vi.mock('@/lib/ssr/theme-world-builder', () => ({ ThemeWorldBuilder: { pluginsWithServerBundle: () => [] } }));
vi.mock('@/lib/ssr/host/theme-render-host-pool', () => ({
  ThemeRenderHostPool: { leave: (siteId: string, signature: string) => left.push([siteId, signature]) },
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
      return { bodyHtml: '<p></p>' };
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

describe('ProgramRenderPool and the Node world it replaces', () => {
  const settings = ThemeRenderSettings.from({});
  const request = { content: null, locale: 'en', requestPath: '/', prefetched: {} } as unknown as IThemeRenderRequest;
  const generation = (version: string) =>
    ThemeSsrGeneration.from({ activeTheme: { slug: 'demo', version }, plugins: [{ slug: 'shop', version: '1' }] }, () => '');

  it("retires a native site's Node render host as soon as its program is ready, without another page", async () => {
    const g = generation('3.0.0');
    // The first page waits for the program and is drawn by it; a Node world that was started anyway goes.
    expect(await ProgramRenderPool.render({ generation: g, settings, frontendDir: '/frontend', request, siteId: 'native-site', refuseProblems: true })).not.toBeNull();
    await vi.waitFor(() => expect(left).toContainEqual(['native-site', g.signature]));
  });

  it('keeps the Node render host of a site that only compares the native renderer', async () => {
    const g = generation('4.0.0');
    await ProgramRenderPool.render({ generation: g, settings, frontendDir: '/frontend', request, siteId: 'compare-site' });
    await vi.waitFor(async () => expect(await ProgramRenderPool.render({ generation: g, settings, frontendDir: '/frontend', request, siteId: 'compare-site' })).not.toBeNull());
    expect(left.some(([site]) => site === 'compare-site')).toBe(false);
  });
});
