import { describe, expect, it, vi } from 'vitest';
import { PluginHostCollectionPrune } from '@core/plugin/host/plugin-host-collection-prune';

describe('PluginHostCollectionPrune', () => {
  const setup = () => {
    const listeners = new Set<(data: any) => void>();
    const kept = { slug: 'fcp_shop_products' };
    const retired = { slug: 'fcp_shop_reviews' };
    const other = { slug: 'fcp_blog_posts' };
    const manager: any = {
      hooks: { on: vi.fn((_e: string, fn: any) => listeners.add(fn)), off: vi.fn((_e: string, fn: any) => listeners.delete(fn)) },
      registeredCollections: new Map<string, any>([
        ['fcp_shop_products', { collection: kept, pluginSlug: 'shop' }],
        ['fcp_shop_reviews', { collection: retired, pluginSlug: 'shop' }],
        ['fcp_blog_posts', { collection: other, pluginSlug: 'blog' }],
      ]),
    };
    const emit = (data: any) => listeners.forEach((fn) => fn(data));
    return { manager, emit, kept, listeners };
  };
  const logger = { info: vi.fn(), error: vi.fn() } as any;
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('forgets a collection the replaced process registered and the new one did not', async () => {
    const { manager, emit, kept, listeners } = setup();
    const settled = PluginHostCollectionPrune.watch(manager, 'shop', logger);
    emit({ pluginSlug: 'shop', collection: kept });
    settled([Promise.resolve()]);
    await flush();

    expect([...manager.registeredCollections.keys()]).toEqual(['fcp_shop_products', 'fcp_blog_posts']);
    expect(listeners.size).toBe(0);
  });

  it('removes nothing when a registration of the new process failed', async () => {
    const { manager, emit, kept } = setup();
    const settled = PluginHostCollectionPrune.watch(manager, 'shop', logger);
    emit({ pluginSlug: 'shop', collection: kept });
    settled([Promise.resolve(), Promise.reject(new Error('boom'))]);
    await flush();

    expect(manager.registeredCollections.size).toBe(3);
  });

  it('keeps every collection, and says so, when the new process registered none', async () => {
    const { manager } = setup();
    PluginHostCollectionPrune.watch(manager, 'shop', logger)([Promise.resolve()]);
    await flush();

    expect(manager.registeredCollections.size).toBe(3);
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('registered none of its 2 collection(s)'));
  });

  it('applies every registration when one throws at once, and leaves no rejection unawaited', async () => {
    const { manager } = setup();
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const applied: string[] = [];
    const apply = (name: string) => {
      applied.push(name);
      if (name === 'route') throw new Error('route refused');
      return name === 'settings' ? Promise.reject(new Error('settings refused')) : Promise.resolve();
    };
    expect(() => PluginHostCollectionPrune.applyAll(manager, 'shop', logger, ['settings', 'route', 'hook'], apply)).toThrow('route refused');
    await flush();
    process.off('unhandledRejection', unhandled);

    expect(applied).toEqual(['settings', 'route', 'hook']);
    expect(unhandled).not.toHaveBeenCalled();
    expect(manager.registeredCollections.size).toBe(3);
  });
});
