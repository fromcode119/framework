import { ThemeHeadModel } from '@fromcode119/document-plan';
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentHeadView } from '@/lib/document/document-head-view';
import { ThemeSsrMarkup } from '@/lib/ssr/theme-ssr-markup';

/**
 * The islands document boots its runtime on the visitor's first intent, so a parse-time `modulepreload`
 * of the theme entry only downloads script before first paint that nothing on it uses — on a phone that
 * hint alone held the score near 88.
 */
describe('DocumentHeadView', () => {
  it('emits no modulepreload for the theme entry or its chunks', () => {
    const theme = {
      slug: 'demo', apiUrl: 'https://api.example.test', cssVariables: '', inlinedCss: '', fallbackCssHrefs: [],
      preloadLinks: [], elementLinks: [], inlinedBootScript: '', externalStylesheets: [], prefetchData: {}, lcpPreload: null,
      injectorScript: '', warmupScript: 'WARMUP', versionedEntryUrl: 'https://api.example.test/themes/demo/ui/bundle.js?v=1',
      warmupUrls: ['https://api.example.test/themes/demo/ui/bundle.js?v=1', 'https://api.example.test/themes/demo/ui/chunk-a.js'],
    } as unknown as ThemeHeadModel;
    const html = renderToStaticMarkup(DocumentHeadView.render({
      page: {}, site: {}, theme, markup: null, injections: [], runtimeScriptPath: '/fc-runtime/r.js', layoutInlineCss: '', inlineScripts: { colorScheme: '', session: '', earlyInteraction: '', runtimeBoot: '' },
    }) as any);
    expect(html).toContain('fromcode:theme-entry');
    expect(html).not.toContain('modulepreload');
    expect(html).not.toContain('WARMUP');
  });

  it('puts plugin default sheets ahead of the theme stylesheet, so the theme wins a tie', () => {
    const theme = {
      slug: 'demo', apiUrl: '', cssVariables: '', inlinedCss: '.card{color:red}', inlinedCssHrefs: ['/a.css?v=1', '/b.css?v=1'], fallbackCssHrefs: [],
      preloadLinks: [], elementLinks: [], inlinedBootScript: '', prefetchData: {}, lcpPreload: null, injectorScript: '', versionedEntryUrl: '',
    } as unknown as ThemeHeadModel;
    const markup = ThemeSsrMarkup.from('<main><style data-fc-plugin-default="beta-collection">.card{color:black}</style></main>');
    const html = renderToStaticMarkup(DocumentHeadView.render({
      page: {}, site: {}, theme, markup, injections: [], runtimeScriptPath: '', layoutInlineCss: '', inlineScripts: { colorScheme: '', session: '', earlyInteraction: '', runtimeBoot: '' },
    }) as any);
    expect(html).toContain('<style data-theme="demo" data-fc-sheets="/a.css?v=1 /b.css?v=1">');
    expect(html.indexOf('data-fc-plugin-default="beta-collection"')).toBeGreaterThan(-1);
    expect(html.indexOf('data-fc-plugin-default="beta-collection"')).toBeLessThan(html.indexOf('data-theme="demo"'));
  });
});
