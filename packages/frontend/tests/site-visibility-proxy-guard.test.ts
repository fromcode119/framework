import { HttpApiTransport, SiteVisibilityProxyGuard } from '@fromcode119/document-plan';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The guard memoises per host. These tests use a distinct host each, rather than reaching into the
 * cache to clear it: a test that needs private state reset is a test that is not exercising the
 * class the way a request does.
 */
const answer = (payload: Record<string, unknown>) => ({ ok: true, json: async () => payload }) as unknown as Response;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SiteVisibilityProxyGuard', () => {
  it('carries the site\'s Content-Security-Policy with its verdict, and none when the api sends none', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ site: { isReadable: true }, contentSecurityPolicy: "default-src 'self'" })));
    expect(await SiteVisibilityProxyGuard.verdict('own-theme.test', new HttpApiTransport('http://api'), '')).toEqual({ readable: true, contentSecurityPolicy: "default-src 'self'", circle: null });

    vi.stubGlobal('fetch', vi.fn(async () => answer({ site: { isReadable: true }, contentSecurityPolicy: null })));
    expect(await SiteVisibilityProxyGuard.verdict('platform-theme.test', new HttpApiTransport('http://api'), '')).toEqual({ readable: true, contentSecurityPolicy: null, circle: null });
  });

  it('says when the site shares its circle\'s sign-in, and with which recognition', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ site: { id: '7', isReadable: true, circleSignIn: { recognition: 'immediate' } } })));
    expect((await SiteVisibilityProxyGuard.verdict('circle-member.test', new HttpApiTransport('http://api'), '')).circle).toEqual({ siteId: '7', recognition: 'immediate' });
  });

  it('serves a published site and closes an unpublished one', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ site: { isReadable: true, preview: false } })));
    expect(await SiteVisibilityProxyGuard.isReadable('open.test', new HttpApiTransport('http://api'), '')).toBe(true);

    vi.stubGlobal('fetch', vi.fn(async () => answer({ site: { isReadable: false, preview: false } })));
    expect(await SiteVisibilityProxyGuard.isReadable('closed.test', new HttpApiTransport('http://api'), '')).toBe(false);
  });

  it('opens a closed site for a caller the api recognises, and forwards only the preview cookie', async () => {
    const fetchMock = vi.fn(async () => answer({ site: { isReadable: false, preview: true } }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await SiteVisibilityProxyGuard.isReadable('preview.test', new HttpApiTransport('http://api'), 'session-value')).toBe(true);
    expect(fetchMock.mock.calls[0][1].headers.cookie).toBe('fc_site_preview=session-value');
  });

  it('never serves a preview verdict to an anonymous visitor of the same host', async () => {
    // The verdict is cached, and the cache key includes the credential. Without that, whichever of
    // these two ran first would answer for the other — either leaking the site or locking out its
    // own operator.
    const fetchMock = vi.fn(async (_url: string, init: any) => answer({
      site: { isReadable: false, preview: Boolean(init?.headers?.cookie) },
    }));
    vi.stubGlobal('fetch', fetchMock);

    expect(await SiteVisibilityProxyGuard.isReadable('shared.test', new HttpApiTransport('http://api'), 'session-value')).toBe(true);
    expect(await SiteVisibilityProxyGuard.isReadable('shared.test', new HttpApiTransport('http://api'), '')).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reuses one verdict per caller within the window rather than asking again', async () => {
    const fetchMock = vi.fn(async () => answer({ site: { isReadable: true, preview: false } }));
    vi.stubGlobal('fetch', fetchMock);

    await SiteVisibilityProxyGuard.isReadable('cached.test', new HttpApiTransport('http://api'), '');
    await SiteVisibilityProxyGuard.isReadable('cached.test', new HttpApiTransport('http://api'), '');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('fails OPEN when the api cannot be reached — a lookup failure never takes a site down', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('unreachable'); }));
    expect(await SiteVisibilityProxyGuard.isReadable('down.test', new HttpApiTransport('http://api'), '')).toBe(true);
  });

  it('keeps a bounded number of verdicts, however many made-up preview cookies arrive', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer({ site: { isReadable: true } })));
    for (let i = 0; i < 1200; i++) await SiteVisibilityProxyGuard.isReadable('forged.test', new HttpApiTransport('http://api'), `cookie-${i}`);
    expect((SiteVisibilityProxyGuard as any).cache.size).toBeLessThanOrEqual(1000);
  });
});
