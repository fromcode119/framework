// Configures the storefront host (transport, request reader) the server api calls go through.
import '@/lib/server-api/server-api';
import { PageDocPrefetcher, PluginPagePrefetcher, ThemeDataPrefetcher } from '@fromcode119/document-plan';
import { describe, it, expect, vi, afterEach } from 'vitest';

// A plugin's own page loaded its list after mount, so the server sent a spinner: the plugin now declares
// the records its page needs, and the storefront fetches them before rendering.
describe('PluginPagePrefetcher', () => {
  const plugins = [{
    slug: 'shop',
    ui: { pagePrefetch: [{ recipe: 'shop.index', key: 'list', path: 'items', query: { limit: '24', view: 'card' }, requestQuery: { category: 'categorySlug' } }] },
  }];

  afterEach(() => vi.restoreAllMocks());

  it('fetches the declaring plugin\'s own route with the fixed and the address\'s parameters, sorted', async () => {
    const fetchEntry = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue([{ id: 1 }]);
    const results = await PageDocPrefetcher.prefetch({ recipe: 'shop.index', content: [] }, { ui: {} }, plugins, '?category=kids&utm=x');
    expect(String(fetchEntry.mock.calls[0][0])).toContain('/plugins/shop/items?categorySlug=kids&limit=24&view=card');
    expect(results['shop:list']).toEqual({ query: 'categorySlug=kids&limit=24&view=card', data: [{ id: 1 }] });
  });

  it('fetches nothing for a page of another recipe, or a page with none', async () => {
    const fetchEntry = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue([]);
    expect(await PageDocPrefetcher.prefetch({ recipe: 'other', content: [] }, { ui: {} }, plugins, '')).toEqual({});
    expect(await PageDocPrefetcher.prefetch({ content: [] }, { ui: {} }, plugins, '')).toEqual({});
    expect(fetchEntry).not.toHaveBeenCalled();
  });

  it('fetches an every-page entry for any page, recipe or none', async () => {
    const fetchEntry = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue({ display: {} });
    const everywhere = [{ slug: 'money', ui: { pagePrefetch: [{ everyPage: true, key: 'display', path: 'display' }] } }];
    expect((await PageDocPrefetcher.prefetch({ content: [] }, { ui: {} }, everywhere, ''))['money:display']).toEqual({ query: '', data: { display: {} } });
    expect((await PageDocPrefetcher.prefetch({ recipe: 'other', content: [] }, { ui: {} }, everywhere, ''))['money:display']).toEqual({ query: '', data: { display: {} } });
    expect(String(fetchEntry.mock.calls[0][0])).toContain('/plugins/money/display');
  });

  it('refuses a route that leaves the plugin\'s base, and leaves out a fetch that came back empty', async () => {
    const fetchEntry = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue(undefined);
    const results: Record<string, unknown> = {};
    const escaping = [{ slug: 'shop', ui: { pagePrefetch: [
      { recipe: 'r', key: 'a', path: '../system/users' },
      { recipe: 'r', key: 'b', path: 'https://evil.example/x' },
      { recipe: 'r', key: 'c', path: 'items' },
    ] } }];
    await PluginPagePrefetcher.prefetch({ recipe: 'r' }, escaping, '', 'http://api', results);
    expect(fetchEntry).toHaveBeenCalledTimes(1);
    expect(String(fetchEntry.mock.calls[0][0])).toContain('/plugins/shop/items');
    expect(results).toEqual({});
  });

  it('fetches for a page whose content holds the entry\'s block, and for no other page', async () => {
    const fetchEntry = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue({ doors: [] });
    const byBlock = [{ slug: 'shop', ui: { pagePrefetch: [{ block: 'shop-list', key: 'list', path: 'items', requestQuery: { preview: 'preview' } }] } }];
    const results = await PageDocPrefetcher.prefetch({ content: [{ id: 'a', type: 'shop-list', data: {} }] }, { ui: {} }, byBlock, '?preview=k');
    expect(String(fetchEntry.mock.calls[0][0])).toContain('/plugins/shop/items?preview=k');
    expect(results['shop:list']).toEqual({ query: 'preview=k', data: { doors: [] } });
    expect(await PageDocPrefetcher.prefetch({ content: [{ id: 'b', type: 'other', data: {} }] }, { ui: {} }, byBlock, '')).toEqual({});
    expect(fetchEntry).toHaveBeenCalledTimes(1);
  });

  it('fetches for a block the theme declares it draws inside one of its own blocks', async () => {
    const fetchEntry = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue([{ slug: 'p' }]);
    const signup = [{ slug: 'shop', ui: { pagePrefetch: [{ block: 'shop-signup', key: 'programs', path: 'programs' }] } }];
    const page = { content: [{ id: 'h', type: 'theme-hero', data: {} }] };
    // The content names only the theme's hero; the hero draws the plugin's block within itself.
    expect(await PageDocPrefetcher.prefetch(page, { ui: {} }, signup, '')).toEqual({});
    const results = await PageDocPrefetcher.prefetch(page, { ui: { blockEmbeds: { 'theme-hero': ['shop-signup'] } } }, signup, '');
    expect(results['shop:programs']).toEqual({ query: '', data: [{ slug: 'p' }] });
    // A declaration for a block the page does not hold adds nothing.
    expect(await PageDocPrefetcher.prefetch({ content: [{ id: 'o', type: 'other', data: {} }] }, { ui: { blockEmbeds: { 'theme-hero': ['shop-signup'] } } }, signup, '')).toEqual({});
    expect(fetchEntry).toHaveBeenCalledTimes(1);
  });

  it('fetches a theme entry that names pages only for a page of that slug, and never on every page', async () => {
    const fetchEntry = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue({ html: 'p' });
    const theme = { ui: { prefetchApis: [{ key: 'legal:policy', pluginSlug: 'legal', path: '/policy', pages: ['cookies-policy'] }] } };
    const results = await PageDocPrefetcher.prefetch({ slug: 'cookies-policy', content: [] }, theme, [], '');
    expect(String(fetchEntry.mock.calls[0][0])).toContain('/plugins/legal/policy');
    expect(results['legal:policy']).toBeDefined();
    expect(await PageDocPrefetcher.prefetch({ slug: 'home', content: [] }, theme, [], '')).toEqual({});
    expect(await PageDocPrefetcher.prefetch({ content: [] }, theme, [], '')).toEqual({});
    expect(fetchEntry).toHaveBeenCalledTimes(1);
  });

  describe('a plugin\'s own record page', () => {
    const owning = [{ slug: 'shop', ui: { pagePrefetch: [{ collection: 'catalog', key: 'item', path: 'items/:slug' }] } }];

    it('fetches the record\'s route with its own field, for a record the site resolved from that plugin\'s collection', async () => {
      const fetchEntry = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue({ id: 7, slug: 'бебешка-дрънкалка' });
      const results = await PageDocPrefetcher.prefetch({ slug: 'бебешка-дрънкалка' }, { ui: {} }, owning, '', { plugin: 'shop', type: 'catalog' });
      expect(String(fetchEntry.mock.calls[0][0])).toContain(`/plugins/shop/items/${encodeURIComponent('бебешка-дрънкалка')}`);
      expect(results['shop:item']).toEqual({ query: '', data: { id: 7, slug: 'бебешка-дрънкалка' } });
    });

    it('fetches nothing for another plugin\'s record, another collection, a page no plugin resolved, or a recipe page', async () => {
      const fetchEntry = vi.spyOn(ThemeDataPrefetcher, 'fetchEntry').mockResolvedValue({});
      expect(await PageDocPrefetcher.prefetch({ slug: 'x' }, { ui: {} }, owning, '', { plugin: 'blog', type: 'catalog' })).toEqual({});
      expect(await PageDocPrefetcher.prefetch({ slug: 'x' }, { ui: {} }, owning, '', { plugin: 'shop', type: 'brands' })).toEqual({});
      expect(await PageDocPrefetcher.prefetch({ slug: 'x' }, { ui: {} }, owning, '')).toEqual({});
      expect(await PageDocPrefetcher.prefetch({ slug: 'x', recipe: 'shop.index' }, { ui: {} }, owning, '')).toEqual({});
      expect(fetchEntry).not.toHaveBeenCalled();
    });

    it('fills a route only from a field the record holds as one path segment', () => {
      expect(PluginPagePrefetcher.routeFor('items/:slug', { slug: 'a/b' })).toBe('');
      expect(PluginPagePrefetcher.routeFor('items/:slug', { slug: '..' })).toBe('');
      expect(PluginPagePrefetcher.routeFor('items/:slug', { slug: { bg: 'x' } })).toBe('');
      expect(PluginPagePrefetcher.routeFor('items/:slug', {})).toBe('');
      expect(PluginPagePrefetcher.routeFor('items/:slug', null)).toBe('');
      expect(PluginPagePrefetcher.routeFor('items/:slug', { slug: 'rattle' })).toBe('items/rattle');
    });
  });

  it('takes an address parameter only when the page has it', () => {
    const entry = { query: { limit: '24' }, requestQuery: { category: 'categorySlug', tag: 'tag' } };
    expect(PluginPagePrefetcher.queryOf(entry, new URLSearchParams('tag=red')).toString()).toBe('limit=24&tag=red');
  });

  it('reads a record behind the account menu on every section, and the rest only where they are named', () => {
    const shop = [{ slug: 'shop', ui: { pagePrefetch: [
      { account: ['*'], key: 'count', path: 'count' },
      { account: ['orders'], key: 'orders', path: 'orders' },
    ] } }];
    const keys = (section: string) => PluginPagePrefetcher.accountRequests(shop, section).map((request) => request.key);
    expect(keys('orders')).toEqual(['count', 'orders']);
    expect(keys('profile')).toEqual(['count']);
  });
});
