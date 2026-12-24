import { describe, expect, it, vi } from 'vitest';
import { CookieConstants } from '@fromcode119/core';
import { CSRFMiddleware } from '@api/middlewares/csrf-middleware';

describe('CSRFMiddleware', () => {
  it('does not let a client-identification header bypass cookie CSRF checks', async () => {
    const req: any = {
      method: 'POST', path: '/v1/plugins/example/settings', headers: { 'x-framework-client': 'admin-ui' },
      cookies: {}, get(name: string) { return this.headers[name.toLowerCase()]; },
    };
    const res: any = {
      cookie: vi.fn(), status: vi.fn(), json: vi.fn(),
    };
    res.status.mockReturnValue(res);
    const next = vi.fn();

    await new CSRFMiddleware().handle(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('keeps authorization-header clients exempt from cookie CSRF checks', async () => {
    const req: any = {
      method: 'POST', path: '/v1/plugins/example/settings', headers: { authorization: 'Bearer token' },
      cookies: {}, get: vi.fn(),
    };
    const res: any = { cookie: vi.fn() };
    const next = vi.fn();

    await new CSRFMiddleware().handle(req, res, next);

    expect(next).toHaveBeenCalledOnce();
  });

  it.each([
    ['an Authorization header', { authorization: 'x' }],
    ['an x-api-key header', { 'x-api-key': 'x' }],
  ])('still needs the CSRF token when %s rides along with a session cookie', async (_label, extra) => {
    const req: any = {
      method: 'POST', path: '/v1/plugins/example/settings',
      headers: { ...extra, cookie: `${CookieConstants.AUTH_TOKEN}=session-jwt` },
      cookies: {}, get(name: string) { return this.headers[name.toLowerCase()]; },
    };
    const res: any = { cookie: vi.fn(), status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    const next = vi.fn();

    await new CSRFMiddleware().handle(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it.each([
    ['a form on the site itself passes', 'same-origin', 'navigate', true],
    ['a form on another site is refused', 'cross-site', 'navigate', false],
    ['a form on another host of the same domain is refused', 'same-site', 'navigate', false],
    ['a script call still needs the token', 'same-origin', 'cors', false],
  ])('%s', async (_label, site, mode, passes) => {
    const req: any = {
      method: 'POST', path: '/v1/plugins/example/answer',
      headers: { 'content-type': 'application/x-www-form-urlencoded', 'sec-fetch-site': site, 'sec-fetch-mode': mode, cookie: `${CookieConstants.AUTH_TOKEN}=session-jwt` },
      cookies: {}, get(name: string) { return this.headers[name.toLowerCase()]; },
    };
    const res: any = { cookie: vi.fn(), status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    const next = vi.fn();

    await new CSRFMiddleware().handle(req, res, next);

    expect(next).toHaveBeenCalledTimes(passes ? 1 : 0);
  });

  /** The updater service reports to `/internal/updater/status` with the deployment secret, never a cookie. */
  describe('a service of this deployment on an /internal route', () => {
    const post = (headers: Record<string, string>) => ({
      method: 'POST', path: '/v1/internal/updater/status', headers, cookies: {},
      get(name: string) { return (this as any).headers[name.toLowerCase()]; },
    });
    const run = async (req: any) => {
      const res: any = { cookie: vi.fn(), status: vi.fn(), json: vi.fn() };
      res.status.mockReturnValue(res);
      const next = vi.fn();
      await new CSRFMiddleware().handle(req, res, next);
      return { res, next };
    };

    it('is let through with the right secret', async () => {
      vi.stubEnv('INTERNAL_SERVICE_SECRET', 's'.repeat(64));
      const { next } = await run(post({ 'x-fromcode-internal-secret': 's'.repeat(64) }));
      expect(next).toHaveBeenCalledOnce();
      vi.unstubAllEnvs();
    });

    it('still needs the CSRF token with a wrong secret', async () => {
      vi.stubEnv('INTERNAL_SERVICE_SECRET', 's'.repeat(64));
      const { res, next } = await run(post({ 'x-fromcode-internal-secret': 'x'.repeat(64) }));
      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
      vi.unstubAllEnvs();
    });
  });
});

describe('CSRFMiddleware and the OAuth / MCP surfaces', () => {
  const post = async (path: string, headers: Record<string, string> = {}) => {
    const req: any = { method: 'POST', path, headers, cookies: {}, get(name: string) { return this.headers[name.toLowerCase()]; } };
    const res: any = { cookie: vi.fn(), status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    const next = vi.fn();
    await new CSRFMiddleware().handle(req, res, next);
    return { next, res };
  };

  it('lets a key-less client reach the bare hosted MCP transport, so it gets the 401 that points to sign-in', async () => {
    expect((await post('/api/mcp')).next).toHaveBeenCalledOnce();
  });

  it('lets an app call the token and registration endpoints, which read no cookie', async () => {
    expect((await post('/api/oauth/token')).next).toHaveBeenCalledOnce();
    expect((await post('/api/oauth/register')).next).toHaveBeenCalledOnce();
  });

  it('keeps the token management beside the MCP key routes under CSRF: it acts on the admin\'s session', async () => {
    for (const path of ['/api/mcp/tokens', '/api/mcp/tokens/abc', '/api/plugins/shop/mcp/tokens']) {
      const { next, res } = await post(path, { cookie: `${CookieConstants.AUTH_TOKEN}=session-jwt` });
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
    }
  });

  it('exempts the OAuth app endpoints at their real address only, not a path that merely ends like one', async () => {
    for (const path of ['/api/plugins/shop/oauth/token', '/api/x/oauth/register', '/oauth/token']) {
      const { next } = await post(path, { cookie: `${CookieConstants.AUTH_TOKEN}=session-jwt` });
      expect(next).not.toHaveBeenCalled();
    }
    expect((await post('/api/v1/oauth/token')).next).toHaveBeenCalledOnce();
  });

  it('keeps the consent decision under CSRF: it acts on the signed-in session', async () => {
    const { next, res } = await post('/api/oauth/authorize', { cookie: `${CookieConstants.AUTH_TOKEN}=session-jwt` });
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });
});
