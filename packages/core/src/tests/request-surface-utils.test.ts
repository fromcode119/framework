import { describe, expect, it } from 'vitest';
import { RequestSurfaceUtils } from '@core/utils/request-surface-utils';
import { ConsoleMountUtils } from '@core/utils/console-mount-utils';
import { PlatformHandoffReturnUtils } from '@core/utils/platform-handoff-return-utils';

describe('RequestSurfaceUtils', () => {
  it('tells extension assets from admin pages under the same root', () => {
    expect(RequestSurfaceUtils.isExtensionAssetPath('/plugins/zeta/ui/bundle.js')).toBe(true);
    expect(RequestSurfaceUtils.isExtensionAssetPath('/api/plugins/zeta/ui/style.css')).toBe(true);
    expect(RequestSurfaceUtils.isExtensionAssetPath('/themes/atlantis/public/logo.svg')).toBe(true);
    expect(RequestSurfaceUtils.isExtensionAssetPath('/plugins/chi/settings')).toBe(false);
    expect(RequestSurfaceUtils.isExtensionAssetPath('/plugins/installed')).toBe(false);
    expect(RequestSurfaceUtils.isExtensionAssetPath('/plugins/zeta/ui')).toBe(false);
    expect(RequestSurfaceUtils.isExtensionAssetPath('/media')).toBe(false);
  });

  it('on an admin host only the api, uploads and extension assets are api paths', () => {
    expect(RequestSurfaceUtils.isApiPathOnAppHost('/api/auth/host')).toBe(true);
    expect(RequestSurfaceUtils.isApiPathOnAppHost('/uploads/a.png')).toBe(true);
    expect(RequestSurfaceUtils.isApiPathOnAppHost('/plugins/zeta/ui/bundle.js')).toBe(true);
    expect(RequestSurfaceUtils.isApiPathOnAppHost('/media')).toBe(false);
    expect(RequestSurfaceUtils.isApiPathOnAppHost('/plugins/chi/settings')).toBe(false);
    expect(RequestSurfaceUtils.isApiPath('/plugins/chi/settings')).toBe(true);
  });

  it('classifies admin requests from the framework client header', () => {
    expect(RequestSurfaceUtils.isAdminRequestContext({
      headers: { 'x-framework-client': 'admin-ui' },
      url: '/api/auth/login',
    })).toBe(true);
  });

  it('a request through a site console path is the console, even with no client header', () => {
    const returned = { headers: { 'x-fc-console-mount': '/admin', host: 'shop.example.com' }, url: '/api/plugins/replies/connection/complete' };
    expect(RequestSurfaceUtils.isAdminRequestContext(returned)).toBe(true);
    expect(RequestSurfaceUtils.isFrontendRequestContext(returned)).toBe(false);
    expect(ConsoleMountUtils.isMountedRequest({ headers: { 'x-fc-console-mount': 'not a path' } })).toBe(false);
    expect(ConsoleMountUtils.isMountedRequest({ headers: {} })).toBe(false);
  });

  it('the return from a provider dialog with a platform handoff is the console, with no header or referer', () => {
    const back = { originalUrl: '/api/plugins/sigma/connection/complete?handoff=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', headers: { referer: 'https://www.facebook.com/' } };
    expect(RequestSurfaceUtils.isAdminRequestContext(back)).toBe(true);
    expect(RequestSurfaceUtils.isFrontendRequestContext(back)).toBe(false);
    expect(RequestSurfaceUtils.isAdminRequestContext({ originalUrl: '/api/v1/plugins/sigma/done?handoff=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' })).toBe(true);
  });

  it('the hand-over from a selling site into a workspace console is the console', () => {
    const enter = { originalUrl: '/api/v1/auth/workspace-console/enter?token=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', headers: { referer: 'https://seller.example/' } };
    expect(RequestSurfaceUtils.isAdminRequestContext(enter)).toBe(true);
    expect(RequestSurfaceUtils.isFrontendRequestContext(enter)).toBe(false);
    expect(PlatformHandoffReturnUtils.matches({ originalUrl: '/api/auth/workspace-console/enter?token=short' })).toBe(false);
    expect(PlatformHandoffReturnUtils.matches({ method: 'POST', originalUrl: '/api/auth/workspace-console/enter?token=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' })).toBe(false);
    expect(PlatformHandoffReturnUtils.matches({ originalUrl: '/api/auth/sign-in-link?token=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' })).toBe(false);
    // With no session yet only the host can name the workspace, so the entry is found by host.
    expect(PlatformHandoffReturnUtils.isWorkspaceConsoleEntry(enter)).toBe(true);
    expect(PlatformHandoffReturnUtils.isWorkspaceConsoleEntry({ originalUrl: '/api/plugins/sigma/done?handoff=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' })).toBe(false);
  });

  it('a handoff parameter outside a plugin route, or an empty one, marks nothing', () => {
    expect(PlatformHandoffReturnUtils.matches({ originalUrl: '/api/plugins/sigma/connection/complete' })).toBe(false);
    expect(PlatformHandoffReturnUtils.matches({ originalUrl: '/api/plugins/sigma/complete?handoff=' })).toBe(false);
    expect(PlatformHandoffReturnUtils.matches({ originalUrl: '/api/cms/pages?handoff=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' })).toBe(false);
    expect(PlatformHandoffReturnUtils.matches({ originalUrl: '/api/plugins/sigma/items?handoff=abc' })).toBe(false);
    expect(PlatformHandoffReturnUtils.matches({ method: 'POST', originalUrl: '/api/plugins/sigma/items?handoff=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' })).toBe(false);
    expect(PlatformHandoffReturnUtils.matches({ originalUrl: '/shop?handoff=abc' })).toBe(false);
  });

  it('classifies frontend requests from the framework client header', () => {
    expect(RequestSurfaceUtils.isFrontendRequestContext({
      headers: { 'x-framework-client': 'frontend-ui' },
      url: '/api/auth/login',
    })).toBe(true);
  });

  it('detects admin auth requests from same-host admin referers', () => {
    expect(RequestSurfaceUtils.isAdminRequestContext({
      headers: { referer: 'https://domain.com/admin/login?next=%2Fadmin' },
      url: '/api/auth/login',
    })).toBe(true);
  });

  it('detects admin requests from admin subdomain origins', () => {
    expect(RequestSurfaceUtils.isAdminRequestContext({
      headers: { origin: 'https://admin.example.test', referer: 'https://admin.example.test/alpha/customers' },
      url: '/api/plugins/alpha/orders?limit=200',
    })).toBe(true);
  });

  it('detects frontend auth requests from same-host frontend referers', () => {
    expect(RequestSurfaceUtils.isFrontendRequestContext({
      headers: { referer: 'https://domain.com/account/security' },
      url: '/api/auth/status',
    })).toBe(true);
  });

  it('does not classify frontend subdomain requests as admin requests', () => {
    expect(RequestSurfaceUtils.isAdminRequestContext({
      headers: { origin: 'https://www.example.test', referer: 'https://www.example.test/account' },
      url: '/api/system/events',
    })).toBe(false);
  });

  it('treats versioned system admin routes as admin api paths', () => {
    expect(RequestSurfaceUtils.isAdminPath('/api/system/admin/users')).toBe(true);
    expect(RequestSurfaceUtils.isApiPath('/api/system/admin/users')).toBe(true);
  });

  it('treats extension admin routes as admin api paths', () => {
    expect(RequestSurfaceUtils.isAdminPath('/api/forge/admin/assistant/models')).toBe(true);
    expect(RequestSurfaceUtils.isApiPath('/api/forge/admin/assistant/models')).toBe(true);
    expect(RequestSurfaceUtils.isExtensionAdminPath('/api/forge/admin/assistant/models')).toBe(true);
  });

  it('does not treat auth api routes as frontend paths without a frontend signal', () => {
    expect(RequestSurfaceUtils.isFrontendPath('/api/auth/login')).toBe(false);
    expect(RequestSurfaceUtils.isAdminPath('/api/auth/login')).toBe(false);
    expect(RequestSurfaceUtils.isApiPath('/api/auth/login')).toBe(true);
  });
});
/**
 * A DOWNLOAD is a top-level navigation: no `origin`, no `referer`, no client header.
 *
 * Opening a generated document from the admin sent none of the three, so admin detection failed,
 * tenancy fell back to resolving the host as a SITE, and the admin's own host is not one — `404
 * unknown_host` on a document the operator was looking at the admin page for. Every download and
 * direct link in the admin had the same hole.
 */
describe('a request that arrives on the admin app is admin traffic', () => {
  const withAdminUrl = async (url: string, run: () => void) => {
    const previous = process.env.ADMIN_URL;
    process.env.ADMIN_URL = url;
    try { run(); } finally {
      if (previous === undefined) delete process.env.ADMIN_URL; else process.env.ADMIN_URL = previous;
    }
  };

  it('recognises the admin app by the address the request arrived on, with no headers to help', async () => {
    await withAdminUrl('https://admin.example.com', () => {
      expect(RequestSurfaceUtils.isAdminRequestContext({
        headers: { 'x-forwarded-host': 'admin.example.com', 'x-forwarded-proto': 'https' },
        url: '/api/plugins/example/documents/303/pdf',
      })).toBe(true);
    });
  });

  it('does NOT mistake a site for the admin app', async () => {
    await withAdminUrl('https://admin.example.com', () => {
      expect(RequestSurfaceUtils.isAdminRequestContext({
        headers: { 'x-forwarded-host': 'someshop.example.com', 'x-forwarded-proto': 'https' },
        url: '/api/plugins/example/documents/303/pdf',
      })).toBe(false);
    });
  });

  it('prefers the forwarded host, because behind a proxy `host` is an internal name', async () => {
    await withAdminUrl('https://admin.example.com', () => {
      expect(RequestSurfaceUtils.isAdminRequestContext({
        headers: { host: 'api:3000', 'x-forwarded-host': 'admin.example.com', 'x-forwarded-proto': 'https' },
        url: '/api/plugins/example/documents/303/pdf',
      })).toBe(true);
    });
  });
});
