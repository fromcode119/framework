import { SiteVisibilityProxyGuard, StorefrontDocumentProxyRules } from '@fromcode119/document-plan';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { StorefrontDocumentProxy } from '@/lib/document/storefront-document-proxy';
import { FrontendProxyRoute } from '@/proxy-route';

const request = (path: string, method = 'GET') => new NextRequest(`http://frontend.local${path}`, { method });

describe('StorefrontDocumentProxy', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('sends a site\'s own-theme policy with its content pages and its themed Next pages alike', async () => {
    const policy = "default-src 'self'; form-action 'self'";
    vi.spyOn(SiteVisibilityProxyGuard, 'verdict').mockResolvedValue({ readable: true, contentSecurityPolicy: policy });

    expect((await StorefrontDocumentProxy.handle(request('/shop'))).headers.get('content-security-policy')).toBe(policy);
    expect((await StorefrontDocumentProxy.handle(request('/register'))).headers.get('content-security-policy')).toBe(policy);
    expect((await StorefrontDocumentProxy.handle(request('/reset-password?token=x'))).headers.get('content-security-policy')).toBe(policy);
    expect((await StorefrontDocumentProxy.handle(request('/logo.png'))).headers.get('content-security-policy')).toBeNull();
  });

  it('answers the holding page for a site that is not published, on its themed Next pages too', async () => {
    vi.spyOn(SiteVisibilityProxyGuard, 'verdict').mockResolvedValue({ readable: false, contentSecurityPolicy: null });

    expect((await StorefrontDocumentProxy.handle(request('/register'))).status).toBe(503);
    expect((await StorefrontDocumentProxy.handle(request('/shop'))).status).toBe(503);
  });

  it('sends no policy for a site on a platform theme', async () => {
    vi.spyOn(SiteVisibilityProxyGuard, 'verdict').mockResolvedValue({ readable: true, contentSecurityPolicy: null });

    expect((await StorefrontDocumentProxy.handle(request('/shop'))).headers.get('content-security-policy')).toBeNull();
  });

  it('rewrites content even where an old deployment still sets the retired flag to false', async () => {
    // Production's .env carried STOREFRONT_DOCUMENT_ISLANDS=false; it must not bring back the old path.
    vi.stubEnv('STOREFRONT_DOCUMENT_ISLANDS', 'false');
    expect((await StorefrontDocumentProxy.handle(request('/'))).headers.get('x-middleware-rewrite')).toBe('http://frontend.local/fc-document');
  });

  it('rewrites the home and content paths to the document route, keeping the query', async () => {
    expect((await StorefrontDocumentProxy.handle(request('/'))).headers.get('x-middleware-rewrite')).toBe('http://frontend.local/fc-document');
    expect((await StorefrontDocumentProxy.handle(request('/platform?preview=1'))).headers.get('x-middleware-rewrite')).toBe('http://frontend.local/fc-document/platform?preview=1');
    expect((await StorefrontDocumentProxy.handle(request('/bg/technologies/react'))).headers.get('x-middleware-rewrite')).toBe('http://frontend.local/fc-document/bg/technologies/react');
  });

  it('serves sign-in, registration, password, email confirmation and account pages as site documents', async () => {
    for (const path of ['/login', '/account', '/account/orders', '/register', '/forgot-password', '/reset-password', '/verify-email']) {
      expect((await StorefrontDocumentProxy.handle(request(path))).headers.get('x-middleware-rewrite'), path).toBe(`http://frontend.local/fc-document${path}`);
    }
  });

  it('leaves the remaining Next pages, the document route, internals and files alone', async () => {
    for (const path of ['/verify-email-change', '/unsubscribe', '/files/share-token', '/fc-document/x', '/internal/ssr-status', '/api/health', '/_next/static/a.js', '/logo.png', '/robots.txt']) {
      expect((await StorefrontDocumentProxy.handle(request(path))).headers.get('x-middleware-rewrite'), path).toBeNull();
    }
  });

  it('never rewrites non-navigation methods', async () => {
    expect((await StorefrontDocumentProxy.handle(request('/contact', 'POST'))).headers.get('x-middleware-rewrite')).toBeNull();
  });
  it('answers 400, not a server error, for a path whose percent-encoding does not decode', async () => {
    vi.spyOn(SiteVisibilityProxyGuard, 'verdict').mockResolvedValue({ readable: true, contentSecurityPolicy: null });

    expect((await StorefrontDocumentProxy.handle(request('/product/1/%%GDPRPOLICYURL%%'))).status).toBe(400);
    expect((await StorefrontDocumentProxy.handle(request('/shop/%E0%A4%A'))).status).toBe(400);
    expect((await StorefrontDocumentProxy.handle(request('/shop/%D0%B0'))).status).not.toBe(400);
  });

  it('runs for exactly the paths every other host runs the rules for', () => {
    // Next needs its matcher as a literal; the rules' copy is what the api asks. One must never drift from the other.
    expect(FrontendProxyRoute.config.matcher[0]).toBe(StorefrontDocumentProxyRules.PROXIED_PATHS);
  });
});
