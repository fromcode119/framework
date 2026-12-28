import { CircleSignInRedirect, HttpApiTransport } from '@fromcode119/document-plan';
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { NextProxyRequest } from '@/lib/document/next-proxy-request';
import { CircleSignInConstants, CookieConstants } from '@fromcode119/core/client';

const PAGE = { 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document', 'user-agent': 'Mozilla/5.0' };

const verdict = (recognition: string) => ({ readable: true, contentSecurityPolicy: null, circle: { siteId: '7', recognition } });

const token = (tenantId: string): string => `h.${Buffer.from(JSON.stringify({ tenantId })).toString('base64url')}.s`;

const target = (path: string, cookies: Record<string, string> = {}, recognition = 'immediate', headers: Record<string, string> = PAGE) => {
  const cookie = Object.entries(cookies).map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('; ');
  // No api to ask here, so a session is taken as still accepted.
  return CircleSignInRedirect.target(new NextProxyRequest(new NextRequest(`https://shop.test${path}`, { headers: { ...headers, ...(cookie ? { cookie } : {}) } })), verdict(recognition), 'shop.test', new HttpApiTransport(''));
};

describe('CircleSignInRedirect', () => {
  it('asks once per browser session where recognition is immediate', async () => {
    expect(await target('/cart?x=1')).toBe(`${CircleSignInConstants.apiPath('/circle/go')}?return=%2Fcart%3Fx%3D1`);
    expect(await target('/cart', { [CircleSignInConstants.SEEN_COOKIE]: '1' })).toBeNull();
  });

  it('asks only on the sign-in page where recognition waits for it', async () => {
    expect(await target('/cart', {}, 'on_sign_in')).toBeNull();
    expect(await target('/login', { [CircleSignInConstants.SEEN_COOKIE]: '1' }, 'on_sign_in')).not.toBeNull();
  });

  it('does not send a page straight back where it just came from', async () => {
    expect(await target('/login', { [CircleSignInConstants.SKIP_COOKIE]: '/login' })).toBeNull();
    expect(await target(`/cart?${CircleSignInConstants.SKIP_PARAM}=1`)).toBeNull();
  });

  it('offers a new sign-in to the circle on the next page, once', async () => {
    const signedIn = { [CookieConstants.CLIENT_AUTH_TOKEN]: token('7') };
    expect(await target('/account', signedIn, 'on_sign_in')).not.toBeNull();
    expect(await target('/account', { ...signedIn, [CircleSignInConstants.LINKED_COOKIE]: '1' })).toBeNull();
  });

  it('treats another site\'s session on a shared domain as none', async () => {
    const cookies = { [CookieConstants.CLIENT_AUTH_TOKEN]: token('8'), [CircleSignInConstants.LINKED_COOKIE]: '1' };
    expect(await target('/cart', cookies, 'on_sign_in')).not.toBeNull();
  });

  it.each([
    ['a script request', { ...PAGE, 'sec-fetch-mode': 'cors' }],
    ['a prefetch', { ...PAGE, 'sec-purpose': 'prefetch' }],
    ['a search engine', { ...PAGE, 'user-agent': 'Googlebot/2.1' }],
    ['a search engine\'s own testing tool', { ...PAGE, 'user-agent': 'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)' }],
    ['a client that sends no fetch headers', { 'user-agent': 'curl/8' }],
  ])('leaves %s alone', async (_case, headers) => {
    expect(await target('/cart', {}, 'immediate', headers as Record<string, string>)).toBeNull();
  });

  it('goes back to the circle when this site\'s session has ended meanwhile', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })));
    const request = new NextRequest('https://shop.test/cart', { headers: { ...PAGE, cookie: `${CookieConstants.CLIENT_AUTH_TOKEN}=${token('7')}; ${CircleSignInConstants.LINKED_COOKIE}=1` } });
    expect(await CircleSignInRedirect.target(new NextProxyRequest(request), verdict('on_sign_in'), 'shop.test', new HttpApiTransport('http://api'))).not.toBeNull();
    vi.unstubAllGlobals();
  });

  it('goes back to the circle when only the signed-in marker is left', async () => {
    expect(await target('/cart', { [CookieConstants.CLIENT_SESSION_MARKER]: '1', [CircleSignInConstants.SEEN_COOKIE]: '1' }, 'on_sign_in')).not.toBeNull();
  });

  it('does nothing on a site that shares no sign-in', async () => {
    const request = new NextRequest('https://shop.test/cart', { headers: PAGE });
    expect(await CircleSignInRedirect.target(new NextProxyRequest(request), { readable: true, contentSecurityPolicy: null, circle: null }, 'shop.test', new HttpApiTransport(''))).toBeNull();
  });
});
