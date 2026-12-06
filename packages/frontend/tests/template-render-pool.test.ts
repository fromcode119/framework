import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ForkGuestLauncher } from '@fromcode119/core/process';
import { ThemeRenderIdentities } from '@/lib/ssr/host/theme-render-identities';
import { ThemeRenderSettings } from '@/lib/ssr/host/theme-render-settings';
import { ThemeSsrGeneration } from '@/lib/ssr/theme-ssr-generation';
import { TemplateRenderHost } from '@/lib/ssr/template/template-render-host';
import { TemplateRenderPool } from '@/lib/ssr/template/template-render-pool';
import type { IThemeRenderRequest } from '@/lib/ssr/host/interfaces/theme-render-request.interface';

// The renderer is a native program shipped with the storefront build; point at one to run this suite.
describe.skipIf(!process.env.TEMPLATE_RENDERER_BIN)('TemplateRenderPool', () => {
  const program = process.env.TEMPLATE_RENDERER_BIN || '';
  const root = mkdtempSync(path.join(os.tmpdir(), 'template-pool-'));
  const write = (file: string, text: string) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  // Files are laid down in beforeAll: a skipped suite's body still runs to collect its tests.
  beforeAll(() => {
    write('frontend/dist-host/template-renderer', '');
    copyFileSync(program, path.join(root, 'frontend', TemplateRenderHost.PROGRAM));
    write('themes/demo/ui-templates/page.html', '<div class="{{ contentClassName }}" data-assets="{{ platform.themeAssets }}">\n  <h1>{{ t.demo.title }}</h1>\n  {% include platform.slots["frontend.content.display"] %}\n</div>');
    write('themes/demo/ui-ssr/i18n/0-bg.json', JSON.stringify({ demo: { title: 'Тема' } }));
    write('plugins/shop/ui-templates/slots/frontend.content.display.html', '<p>{{ t.shop.buy }} {{ content.title }}</p>');
    write('plugins/shop/ui-ssr/i18n/0-bg.json', JSON.stringify({ shop: { buy: 'Купи', unused: 'x' } }));
    write('plugins/blog/ui-ssr/i18n/0-bg.json', JSON.stringify({ blog: { more: 'Още' } }));
  });
  const config = { activeTheme: { slug: 'demo', version: '1.0.0' }, plugins: [{ slug: 'shop', version: '1' }, { slug: 'blog', version: '1' }], site: { id: 's1' } };
  const generation = ThemeSsrGeneration.from(config, () => '');
  const settings = ThemeRenderSettings.from({});
  const request: IThemeRenderRequest = {
    content: { title: '<Книга>' }, locale: 'bg', contentClassName: 'page', contentStyle: null, requestPath: '/', requestOrigin: 'http://x',
    config, serverTranslations: { demo: { title: 'Сървър' } }, prefetched: {},
  };
  const args = {
    generation, settings, frontendDir: path.join(root, 'frontend'), themesDir: path.join(root, 'themes'), pluginsDir: path.join(root, 'plugins'), request, siteId: 's1',
  };
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  // The first request of a generation starts its renderer beside it and renders the other way.
  const rendered = async (input: typeof args) => {
    const first = await TemplateRenderPool.render(input);
    if (first === 'missing') return first;
    await TemplateRenderPool.whenStarted(input.generation.signature);
    return TemplateRenderPool.render(input);
  };

  it('renders the page in a native process with the theme layer over the server dictionary', async () => {
    expect(TemplateRenderHost.themeHasTemplates(args.themesDir, 'demo')).toBe(true);
    const markup = await rendered(args);
    expect(markup).not.toBe('missing');
    if (!markup || markup === 'missing') throw new Error('no markup');
    expect(markup.bodyHtml).toBe('<div class="page" data-assets="/api/themes/demo/ui"><h1>Тема</h1><p>Купи &lt;Книга&gt;</p></div>');
    expect(markup.usedPlugins).toEqual(['shop']);
    expect(markup.translationPaths).toEqual(['demo.title', 'shop.buy']);
    expect(markup.rendersContentSlot).toBe(true);
  });

  it('sends the dictionary once and names it in every later render', async () => {
    const once = ThemeSsrGeneration.from({ ...config, activeTheme: { slug: 'demo', version: '1.0.7' } }, () => '');
    const calls = vi.spyOn(TemplateRenderHost.prototype as unknown as { call: (method: string, route: string) => Promise<unknown> }, 'call');
    for (let i = 0; i < 3; i += 1) {
      const markup = await rendered({ ...args, generation: once, siteId: 's7' });
      if (!markup || markup === 'missing') throw new Error('no markup');
      expect(markup.bodyHtml).toContain('<h1>Тема</h1>');
    }
    const stores = calls.mock.calls.filter(([method]) => method === 'PUT');
    expect(stores).toHaveLength(1);
    calls.mockRestore();
  });

  it('starts one process for concurrent first requests of a generation', async () => {
    // No spawner runs in a test, so every guest starts through the fork launcher.
    const launch = vi.spyOn(ForkGuestLauncher.prototype, 'launchNative');
    const fresh = ThemeSsrGeneration.from({ ...config, activeTheme: { slug: 'demo', version: '1.0.5' } }, () => '');
    const first = await Promise.all([1, 2, 3].map(() => TemplateRenderPool.render({ ...args, generation: fresh, siteId: 's2' })));
    expect(first).toEqual([null, null, null]);
    expect(await TemplateRenderPool.whenStarted(fresh.signature)).toBe(true);
    const pages = await Promise.all([1, 2, 3].map(() => TemplateRenderPool.render({ ...args, generation: fresh, siteId: 's2' })));
    expect(pages.every((page) => page && page !== 'missing')).toBe(true);
    expect(launch).toHaveBeenCalledTimes(1);
    launch.mockRestore();
  });

  it('hands back the uid of a renderer that could not start, and does not start it again on every request', async () => {
    write('themes/broken/ui-templates/page.html', '{% if %}');
    const broken = ThemeSsrGeneration.from({ ...config, activeTheme: { slug: 'broken', version: '1.0.0' } }, () => '');
    const held = (ThemeRenderIdentities as unknown as { bySignature: Map<string, number> }).bySignature;
    const launch = vi.spyOn(ForkGuestLauncher.prototype, 'launchNative');
    expect(await TemplateRenderPool.render({ ...args, generation: broken, siteId: 's3' })).toBeNull();
    expect(await TemplateRenderPool.whenStarted(broken.signature)).toBe(false);
    await vi.waitFor(() => expect(held.has(`template:${broken.signature}`)).toBe(false));
    const started = Date.now();
    expect(await TemplateRenderPool.render({ ...args, generation: broken, siteId: 's3' })).toBeNull();
    expect(Date.now() - started).toBeLessThan(50);
    expect(launch).toHaveBeenCalledTimes(1);
    launch.mockRestore();
  });

  it('never makes a request wait for a renderer that does not answer', async () => {
    // A renderer that is up but never answers its health check: the start waits its whole timeout.
    write('themes/silent/ui-templates/page.html', '<p></p>');
    const silent = ThemeSsrGeneration.from({ ...config, activeTheme: { slug: 'silent', version: '1.0.0' } }, () => '');
    const health = vi.spyOn(TemplateRenderHost.prototype as unknown as { call: () => Promise<unknown> }, 'call').mockRejectedValue(new Error('EACCES'));
    const started = Date.now();
    expect(await TemplateRenderPool.render({ ...args, generation: silent, siteId: 's6' })).toBeNull();
    expect(Date.now() - started).toBeLessThan(50);
    expect(await TemplateRenderPool.whenStarted(silent.signature)).toBe(false);
    health.mockRestore();
  }, 15_000);

  it('leaves a page with a recipe to the component world, which resolves its default design', async () => {
    const withRecipe = { ...request, content: { title: 'x', recipe: 'privacy.cookies' } };
    expect(await TemplateRenderPool.render({ ...args, request: withRecipe })).toBe('missing');
  });

  it("reads a theme's own words from src/i18n and counts the theme when its block template draws a plugin block", async () => {
    write('themes/words/src/i18n/bg.json', JSON.stringify({ nav: { home: 'Начало' } }));
    write('themes/words/ui-templates/page.html', '<nav>{{ t.nav.home }}</nav>{% include platform.slots["frontend.content.display"] %}');
    write('themes/words/ui-templates/blocks/text.html', '<p>{{ content.title }}</p>');
    write('plugins/shop/ui-templates/slots/frontend.content.display.html', '{% include ["blocks/text.html", "plugins/shop/blocks/text.html"] %}');
    const words = ThemeSsrGeneration.from({ ...config, activeTheme: { slug: 'words', version: '1.0.0' } }, () => '');
    const markup = await rendered({ ...args, generation: words, siteId: 's4' });
    if (!markup || markup === 'missing') throw new Error('no markup');
    expect(markup.bodyHtml).toBe('<nav>Начало</nav><p>&lt;Книга&gt;</p>');
    expect(markup.usedPlugins).toEqual(['shop', 'words']);
    expect(markup.translationPaths).toEqual(['nav.home']);
  });

  it('says a page whose templates are incomplete is missing, so the Node world renders it', async () => {
    write('themes/demo/ui-templates/page.html', '{% include "plugins/blog/list.html" %}');
    // A changed template is a new build: a new generation stamp starts a fresh process.
    const next = ThemeSsrGeneration.from({ ...config, activeTheme: { slug: 'demo', version: '1.0.1' } }, () => '');
    expect(await rendered({ ...args, generation: next })).toBe('missing');
  });
});
