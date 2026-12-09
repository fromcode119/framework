import { PublicRouteProxy } from '@fromcode119/document-plan';
import { afterEach, describe, expect, it, vi } from 'vitest';
// Route files export only the class; bind the statics locally.
import { PublicFileRoute } from '@/app/fc-public-route/[...file]/route';
import { SitemapRoute } from '@/app/sitemap.xml/route';
import { WellKnownFileRoute } from '@/app/.well-known/[file]/route';
const getPublicFileRoute = PublicFileRoute.GET;
const getMainSitemap = SitemapRoute.GET;
const getWellKnownFile = WellKnownFileRoute.GET;

describe('Public route handlers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('delegates the root sitemap route to the shared public route proxy', async () => {
    const response = new Response('<root />');
    vi.spyOn(PublicRouteProxy, 'getResponse').mockResolvedValue(response);

    const result = await getMainSitemap();

    expect(PublicRouteProxy.getResponse).toHaveBeenCalledWith('sitemap.xml');
    expect(result).toBe(response);
  });

  it('delegates a well-known file to the shared public route proxy under its full path', async () => {
    const response = new Response('Contact: mailto:security@example.com\n');
    vi.spyOn(PublicRouteProxy, 'getResponse').mockResolvedValue(response);

    const result = await getWellKnownFile(new Request('https://frontend.example.com/.well-known/security.txt'), {
      params: Promise.resolve({ file: 'security.txt' }),
    });

    expect(PublicRouteProxy.getResponse).toHaveBeenCalledWith('.well-known/security.txt');
    expect(result).toBe(response);
  });

  it('delegates a generic feed xml route to the shared public route proxy', async () => {
    const response = new Response('<feed />');
    vi.spyOn(PublicRouteProxy, 'getResponse').mockResolvedValue(response);

    const result = await getPublicFileRoute(new Request('https://frontend.example.com/feed.xml'), {
      params: Promise.resolve({ file: ['feed.xml'] }),
    });

    expect(PublicRouteProxy.getResponse).toHaveBeenCalledWith('feed.xml');
    expect(result).toBe(response);
  });

  it('delegates a generic directory xml route to the shared public route proxy', async () => {
    const response = new Response('<directory />');
    vi.spyOn(PublicRouteProxy, 'getResponse').mockResolvedValue(response);

    const result = await getPublicFileRoute(new Request('https://frontend.example.com/directory.xml'), {
      params: Promise.resolve({ file: ['directory.xml'] }),
    });

    expect(PublicRouteProxy.getResponse).toHaveBeenCalledWith('directory.xml');
    expect(result).toBe(response);
  });

  it('delegates a generic catalog xml route to the shared public route proxy', async () => {
    const response = new Response('<catalog />');
    vi.spyOn(PublicRouteProxy, 'getResponse').mockResolvedValue(response);

    const result = await getPublicFileRoute(new Request('https://frontend.example.com/catalog.xml'), {
      params: Promise.resolve({ file: ['catalog.xml'] }),
    });

    expect(PublicRouteProxy.getResponse).toHaveBeenCalledWith('catalog.xml');
    expect(result).toBe(response);
  });

  it('delegates a plugin-declared txt file (e.g. llms.txt) to the shared public route proxy', async () => {
    const response = new Response('# Site');
    vi.spyOn(PublicRouteProxy, 'getResponse').mockResolvedValue(response);

    const result = await getPublicFileRoute(new Request('https://frontend.example.com/llms.txt'), {
      params: Promise.resolve({ file: ['llms.txt'] }),
    });

    expect(PublicRouteProxy.getResponse).toHaveBeenCalledWith('llms.txt');
    expect(result).toBe(response);
  });

  it('delegates a plugin file in folders (e.g. feeds/google.xml) with its folder', async () => {
    const response = new Response('<rss />');
    vi.spyOn(PublicRouteProxy, 'getResponse').mockResolvedValue(response);

    const result = await getPublicFileRoute(new Request('https://frontend.example.com/feeds/meta/catalog.csv'), {
      params: Promise.resolve({ file: ['feeds', 'meta', 'catalog.csv'] }),
    });

    expect(PublicRouteProxy.getResponse).toHaveBeenCalledWith('feeds/meta/catalog.csv');
    expect(result).toBe(response);
  });
});
