import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrontendConfigCache } from '@fromcode119/document-plan';
import { NextRequest } from 'next/server';
import { StorefrontDocumentRoute } from '@/app/fc-document/[[...path]]/route';
import { DocumentResponseHeaders } from '@/lib/document/document-response-headers';
import { StorefrontDocumentRenderer } from '@/lib/document/storefront-document-renderer';

/**
 * The native front draws a page from the plan and keeps it under the key, and the page leaves with the headers those
 * answers carry. Both are JSON, so the site's security headers must be on them, not only on an HTML document.
 */
describe('StorefrontDocumentRoute site headers on plan answers', () => {
  afterEach(() => { vi.restoreAllMocks(); DocumentResponseHeaders.reset(); });
  const site = { 'content-security-policy': "default-src 'self'", 'strict-transport-security': 'max-age=63072000' };
  const context = { params: Promise.resolve({ path: ['about'] }) };
  const request = () => new NextRequest('https://site.example/fc-document/about', { headers: { host: 'site.example' } });

  it('carries them on the cache key answer', async () => {
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue(site);
    vi.spyOn(FrontendConfigCache, 'read').mockResolvedValue({} as never);
    const answer = await StorefrontDocumentRoute.CACHE_KEY(request(), context);
    expect([answer.headers.get('x-fc-document-plan'), answer.headers.get('content-security-policy'), answer.headers.get('strict-transport-security')])
      .toEqual(['key', site['content-security-policy'], site['strict-transport-security']]);
  });

  it('carries them on the plan answer', async () => {
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue(site);
    vi.spyOn(StorefrontDocumentRenderer, 'render').mockResolvedValue(new Response('{"plan":{},"render":null}', { headers: { 'content-type': 'application/json', 'x-fc-document-plan': '1' } }));
    const answer = await StorefrontDocumentRoute.PLAN(request(), context);
    expect(answer.headers.get('content-security-policy')).toBe(site['content-security-policy']);
  });

  it('leaves a redirect the plan request turned into alone', async () => {
    vi.spyOn(DocumentResponseHeaders, 'forSite').mockResolvedValue(site);
    vi.spyOn(StorefrontDocumentRenderer, 'render').mockResolvedValue(new Response(null, { status: 308, headers: { location: '/x' } }));
    const answer = await StorefrontDocumentRoute.PLAN(request(), context);
    expect(answer.headers.get('content-security-policy')).toBeNull();
  });
});
