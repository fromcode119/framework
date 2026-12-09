import { describe, expect, it } from 'vitest';
import { ThemeHeadLink } from '@/lib/document/theme-head-link';
import { ThemeHeadModel } from '@/lib/document/theme-head-model';
import { PluginInjectionRenderer } from '@/lib/plugin-injection-renderer';

describe('a document plan is plain data', () => {
  it('a theme head model survives JSON and keeps its derived getters', () => {
    const link = ThemeHeadLink.from({ rel: 'preload', href: 'fonts/a.woff2', as: 'font', crossOrigin: 'anonymous' }, 'https://api.test', 'shop')!;
    const other = ThemeHeadLink.from({ rel: 'stylesheet', href: 'https://fonts.test/x.css' }, 'https://api.test')!;
    const data = { slug: 'shop', apiUrl: 'https://api.test', cssVariables: ':root{}', inlinedCss: 'a{}', fallbackCssHrefs: [], headLinks: [link.toData(), other.toData()], inlinedBootScript: '', externalStylesheets: ['https://fonts.test/x.css'], versionedEntryUrl: '/e.js', modulePreloadUrls: ['/c.js'], prefetchData: { k: 1 }, lcpPreload: null };
    const model = ThemeHeadModel.fromData(JSON.parse(JSON.stringify(data)));
    expect(model.toData()).toEqual(data);
    expect(model.preloadLinks).toHaveLength(1);
    expect(model.elementLinks).toHaveLength(0);
    expect(model.preloadLinks[0].elementProps).toEqual(link.elementProps);
    expect(model.injectorScript).toContain('https://fonts.test/x.css');
    expect(model.warmupUrls).toEqual(['/e.js', '/c.js']);
  });

  it('injection descriptors become the same elements the plugin declared, after JSON', () => {
    const descriptors = JSON.parse(JSON.stringify([{ tag: 'script', props: { async: '', 'data-x': '1', class: 'a' }, content: 'var a=1' }, { tag: '', props: {}, content: '' }]));
    const elements = PluginInjectionRenderer.elementsOf(descriptors);
    expect(elements).toHaveLength(1);
    expect(elements[0].type).toBe('script');
    expect((elements[0].props as Record<string, unknown>).async).toBe(true);
    expect((elements[0].props as Record<string, unknown>).className).toBe('a');
    expect((elements[0].props as Record<string, unknown>).dangerouslySetInnerHTML).toEqual({ __html: 'var a=1' });
  });
});
