// Configures the storefront host (transport, request reader) the server api calls go through.
import '@/lib/server-api/server-api';
import { ThemeDataPrefetcher, PageDocPrefetcher } from '@fromcode119/document-plan';
import { renderToStaticMarkup } from 'react-dom/server';
import { PagePrefetchScriptView } from '@/components/page-prefetch-script';
import { describe, it, expect, vi } from 'vitest';

describe('PageDocPrefetcher.deriveValues', () => {
  it('derives the page slug by default', () => {
    const values = PageDocPrefetcher.deriveValues(
      { slug: 'vision-board', content: [] },
      { queryParam: 'slugs' },
    );
    expect(values).toEqual(['vision-board']);
  });

  it('collects generic block slug references, deduped and capped', () => {
    const doc = {
      slug: 'landing',
      content: [
        { data: { slugs: ['a', 'b', { slug: 'c' }] } },
        { data: { productSlugs: ['a'], productSlug: 'd' } },
      ],
    };
    const values = PageDocPrefetcher.deriveValues(doc, {
      queryParam: 'slugs',
      sources: ['pageSlug', 'blockSlugs'],
      maxValues: 4,
    });
    expect(values).toEqual(['landing', 'a', 'b', 'c']);
  });

  it('rejects non-slug-shaped values (query-string injection guard)', () => {
    const doc = { slug: 'ok', content: [{ data: { slugs: ['bad&x=1', 'we ird', 'fine-2'] } }] };
    const values = PageDocPrefetcher.deriveValues(doc, { queryParam: 'slugs', sources: ['pageSlug', 'blockSlugs'] });
    expect(values).toEqual(['ok', 'fine-2']);
  });

  it('returns [] without a queryParam or without a doc', () => {
    expect(PageDocPrefetcher.deriveValues({ slug: 'x' }, { queryParam: '' } as any)).toEqual([]);
    expect(PageDocPrefetcher.deriveValues(null, { queryParam: 'slugs' })).toEqual([]);
  });
});

describe('a theme prefetch entry that names a block', () => {
  const theme = { ui: { prefetchApis: [{ key: 'index', pluginSlug: 'alpha', path: '/items', query: { limit: '500' }, block: 'item-index' }] } };

  it('is fetched only for a page holding that block, never by the every-page pass', async () => {
    const fetched = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue([1]);
    expect(await PageDocPrefetcher.prefetch({ slug: 'a', content: [{ type: 'text' }] }, theme)).toEqual({});
    expect(await ThemeDataPrefetcher.prefetch(theme)).toEqual({});
    expect(fetched).not.toHaveBeenCalled();
    expect(await PageDocPrefetcher.prefetch({ slug: 'b', content: [{ type: 'item-index' }] }, theme)).toEqual({ index: [1] });
    expect(String(fetched.mock.calls[0][0])).toContain('/items?limit=500');
    fetched.mockRestore();
  });
});

describe('a theme prefetch entry that names a block and a variable', () => {
  const entry = { key: 'owner', pluginSlug: 'alpha', path: '/owner', block: 'owner-card', variable: 'ownLook' };

  it('is fetched for every page of a site that filled the variable, and page by page where it is empty', async () => {
    const fetched = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue({ name: 'A' });
    const filled = { ui: { prefetchApis: [entry] }, variables: { ownLook: 'garden' } };
    expect(await ThemeDataPrefetcher.prefetch(filled)).toEqual({ owner: { name: 'A' } });
    const empty = { ui: { prefetchApis: [entry] }, variables: { ownLook: '' } };
    expect(await ThemeDataPrefetcher.prefetch(empty)).toEqual({});
    expect(await PageDocPrefetcher.prefetch({ slug: 'a', content: [{ type: 'owner-card' }] }, empty)).toEqual({ owner: { name: 'A' } });
    fetched.mockRestore();
  });
});

describe('PagePrefetchScriptView', () => {
  it('emits inert JSON the accessor reads, never a script that writes a global', () => {
    const html = renderToStaticMarkup(PagePrefetchScriptView.render({ payload: { k: '</script><b>&' } }));
    expect(html.startsWith('<script type="application/json" data-fc-page-prefetch="">')).toBe(true);
    expect(html).not.toContain('window.');
    expect(html.match(/<\/script>/g)?.length).toBe(1);
    expect(html).toContain('\\u003c');
  });

  it('emits nothing for an empty payload', () => {
    expect(PagePrefetchScriptView.render({ payload: {} })).toBeNull();
  });
});
