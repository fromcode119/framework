import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequestContextUtils, SiteBaseUrl } from '@fromcode119/core';
import { SitePageAccess } from '@api/services/tenants/site-page-access';

const html = (text: string, headers: Record<string, string> = {}) => new Response(text, { headers: { 'content-type': 'text/html', ...headers } });
const moved = (location: string) => new Response(null, { status: 302, headers: { location } });

const read = async (path: string, answers: Response[]) => {
  vi.spyOn(SiteBaseUrl, 'forCurrentSite').mockResolvedValue('https://shop.example');
  vi.spyOn(RequestContextUtils, 'getTenantId').mockReturnValue('shop');
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: URL, init: any) => {
    asked.push(`${url.href} ${init.headers.cookie}`);
    return answers.shift()!;
  });
  const access = new SitePageAccess({ resolveById: async () => ({}) } as any, { openSession: async () => 'pass' } as any);
  return { page: await access.read({ headers: {}, user: { id: 1 } } as any, path), asked };
};

describe('a page of the current site, read for a signed-in person', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

  it('is asked for as a preview, and says where it came from', async () => {
    const { page, asked } = await read('/contacts', [html('<p>Hi</p>')]);
    expect(page).toEqual({ url: 'https://shop.example/contacts?preview=1', path: '/contacts', html: '<p>Hi</p>' });
    expect(asked).toEqual([expect.stringMatching(/^https:\/\/shop\.example\/contacts\?preview=1 \S+=pass$/)]);
  });

  it.each(['/.//elsewhere.example/a', '//elsewhere.example/a', 'https://elsewhere.example/a', '/..//elsewhere.example', '/\\elsewhere.example'])('never leaves the site for %s', async (path) => {
    vi.stubEnv('INTERNAL_FRONTEND_URL', 'http://frontend:3000');
    const { asked } = await read(path, [html('')]);
    expect(new URL(asked[0].split(' ')[0]).host).toBe('frontend:3000');
  });

  it('follows the site, and nobody else', async () => {
    expect((await read('/old', [moved('/new'), html('new')])).page?.path).toBe('/new');
    const away = await read('/old', [moved('https://elsewhere.example/'), html('theirs')]);
    expect([away.page, away.asked.length]).toEqual([null, 1]);
    const twisted = await read('/old', [moved('/.//elsewhere.example/a'), html('')]);
    expect(twisted.asked.every((entry) => entry.startsWith('https://shop.example/'))).toBe(true);
  });

  it('stops reading what is longer than a page', async () => {
    let sent = 0;
    const endless = new ReadableStream({ pull(controller) { sent += 1; controller.enqueue(new Uint8Array(1_000_000)); } });
    const { page } = await read('/', [new Response(endless, { headers: { 'content-type': 'text/html' } })]);
    expect(page).toBeNull();
    expect(sent).toBeLessThan(12);
  });

  it('is nothing for a file, and for a page that is not there', async () => {
    expect((await read('/a.pdf', [html('', { 'content-type': 'application/pdf' })])).page).toBeNull();
    expect((await read('/gone', [new Response('', { status: 404, headers: { 'content-type': 'text/html' } })])).page).toBeNull();
  });
});
