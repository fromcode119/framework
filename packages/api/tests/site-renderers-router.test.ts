import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import express from 'express';
import { ApiPathUtils, InternalServiceAuth, RouteConstants } from '@fromcode119/core';
import { SiteRenderersRouter } from '@api/routes/site-renderers-router';

/** Which renderer draws each site is the storefront warm-up's to read, and nobody else's. */
describe('SiteRenderersRouter', () => {
  const previous = process.env[InternalServiceAuth.ENV_KEY];
  let server: http.Server;

  beforeAll(async () => {
    process.env[InternalServiceAuth.ENV_KEY] = 'site-renderers-router-test-secret-0123456789';
    const tenants = { list: async () => [{ id: 'a' }, { id: 'b' }] } as any;
    const renderers = { read: async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, id === 'a' ? 'native' : 'node'])) } as any;
    const app = express();
    app.use(ApiPathUtils.versioned(''), new SiteRenderersRouter(tenants, renderers).router);
    server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  });
  afterAll(() => {
    server?.close();
    process.env[InternalServiceAuth.ENV_KEY] = previous;
  });

  const get = (headers: Record<string, string>) => fetch(`http://127.0.0.1:${(server.address() as net.AddressInfo).port}${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_SITE_RENDERERS)}`, { headers });

  it('answers each site with its renderer to the internal secret', async () => {
    const response = await get(InternalServiceAuth.requestHeaders());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ renderers: { a: 'native', b: 'node' } });
  });

  it('answers nobody else', async () => {
    expect((await get({})).status).toBe(401);
    expect((await get({ [InternalServiceAuth.HEADER]: 'wrong' })).status).toBe(401);
  });
});
