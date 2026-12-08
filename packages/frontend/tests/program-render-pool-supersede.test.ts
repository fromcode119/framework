import { describe, expect, it, vi } from 'vitest';

const stopped: string[] = [];

vi.mock('@/lib/ssr/program/program-translation', () => ({
  ProgramTranslation: { programFor: vi.fn(async () => '/programs/program.json'), problemsOf: vi.fn(() => []) },
}));
vi.mock('@/lib/ssr/theme-world-builder', () => ({ ThemeWorldBuilder: { pluginsWithServerBundle: () => [] } }));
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
      return { bodyHtml: `<p>${this.generation.token}</p>` };
    }
    stop(): void {
      this.isAlive = false;
      stopped.push(this.generation.token);
    }
  },
}));

import { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';
import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { ProgramRenderPool } from '@/lib/ssr/program/program-render-pool';

describe('ProgramRenderPool', () => {
  const settings = ThemeRenderSettings.from({});
  const request = { content: null, locale: 'en', requestPath: '/', prefetched: {} } as unknown as IThemeRenderRequest;
  const generation = (version: string) =>
    ThemeSsrGeneration.from({ activeTheme: { slug: 'demo', version }, plugins: [{ slug: 'shop', version: '1' }] }, () => '');
  const render = (siteId: string, g: ThemeSsrGeneration) => ProgramRenderPool.render({ generation: g, settings, frontendDir: '/frontend', request, siteId });
  // The first request of a generation starts its host beside it; the next one is answered by it.
  const started = async (siteId: string, g: ThemeSsrGeneration) => {
    await render(siteId, g);
    await vi.waitFor(async () => expect(await render(siteId, g)).not.toBeNull());
  };

  it("stops a site's previous program once the site renders with a new generation", async () => {
    const before = generation('1.0.0');
    const after = generation('1.0.1');
    await started('a', before);
    await started('a', after);
    await vi.waitFor(() => expect(stopped).toContain(before.token));
    expect(stopped).not.toContain(after.token);
  });

  it('keeps a program another site still renders with', async () => {
    const shared = generation('2.0.0');
    const next = generation('2.0.1');
    await started('b', shared);
    await started('c', shared);
    await started('b', next);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(stopped).not.toContain(shared.token);
  });
});
