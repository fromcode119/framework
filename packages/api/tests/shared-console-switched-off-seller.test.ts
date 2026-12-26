import { afterEach, describe, expect, it, vi } from 'vitest';
import { TenantMode, TenantRecord } from '@fromcode119/core';
import { ServerMiddlewareSetup } from '@api/server/server-middleware-setup';
import { TenantRequestBinder } from '@api/server/tenant-request-binder';

/** One customers' console can serve several sites, so the site the request ends on is checked as well. */
describe('a request on a customers\' console another site shares', () => {
  afterEach(() => vi.restoreAllMocks());
  const site = (id: string, state: string) => TenantRecord.from({ id, slug: id, primary_host: `${id}.example`, state, kind: 'site', circle_id: 'c1' });

  const ask = async (seller: TenantRecord) => {
    vi.spyOn(TenantMode, 'isEnabled').mockReturnValue(true);
    const bind = vi.spyOn(TenantRequestBinder.prototype, 'bind').mockResolvedValue(undefined);
    const binder = new TenantRequestBinder({} as never, { error: () => undefined });
    const answer = { status: 0, body: null as unknown };
    const res: any = { locals: {}, status: (code: number) => { answer.status = code; return res; }, json: (body: unknown) => { answer.body = body; return res; } };
    const home = site('home', 'active');
    const self = {
      resolveFirst: async () => home,
      parts: () => ({
        binder: () => binder,
        admin: () => ({ customerConsoleAccount: async () => ({ site: seller, workspace: 'ws-1' }) }),
        soldWorkspaceShortAddress: () => ({ workspaceFor: async () => null }),
      }),
    };
    const req: any = { headers: { host: 'app.home.example' }, get: () => undefined, cookies: {}, query: {}, path: '/api/pages', url: '/api/pages', originalUrl: '/api/pages', method: 'GET' };
    (ServerMiddlewareSetup.prototype as any).runWithTenant.call(self, req, res, 'en', () => undefined);
    await new Promise((resolve) => setImmediate(resolve));
    return { answer, served: bind.mock.calls[0]?.[3]?.id };
  };

  it('is served by the site that sold the workspace while that site is on', async () => {
    expect((await ask(site('german', 'active'))).served).toBe('german');
  });

  it('is refused once that site is switched off', async () => {
    const { answer, served } = await ask(site('german', 'inactive'));
    expect([answer.status, served]).toEqual([503, undefined]);
    expect(answer.body).toEqual({ error: 'tenant_suspended', host: 'app.home.example' });
  });
});
