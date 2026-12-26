import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import express from 'express';
import { ApiPathUtils, InternalServiceAuth, RouteConstants } from '@fromcode119/core';
import { CacheFactory, CacheManager } from '@fromcode119/cache';
import { OpenPagesRouter } from '@api/routes/open-pages-router';

/** The storefront's list of the pages people open outlives the storefront, and is nobody else's to read or change. */
describe('OpenPagesRouter', () => {
  const previous = process.env[InternalServiceAuth.ENV_KEY];
  let server: http.Server;

  beforeAll(async () => {
    process.env[InternalServiceAuth.ENV_KEY] = 'open-pages-router-test-secret-0123456789';
    const app = express();
    app.use(ApiPathUtils.versioned(''), new OpenPagesRouter(new CacheManager(CacheFactory.create('memory', {}))).router);
    server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  });
  afterAll(() => {
    server?.close();
    process.env[InternalServiceAuth.ENV_KEY] = previous;
  });

  const ask = (body?: unknown, headers: Record<string, string> = InternalServiceAuth.requestHeaders()) =>
    fetch(`http://127.0.0.1:${(server.address() as net.AddressInfo).port}${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_OPEN_PAGES)}`,
      body === undefined ? { headers } : { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it('gives back the list it was left, and none before that', async () => {
    expect(await (await ask()).json()).toEqual({ pages: [] });
    const pages = [{ site: 'a.example', path: '/shop', visits: 3, seen: 1, headers: { accept: 'text/html,*/*;q=0.8' } }];
    expect((await ask({ pages })).status).toBe(200);
    expect(await (await ask()).json()).toEqual({ pages });
  });

  it('refuses what is no list, or a longer one than the storefront sends', async () => {
    expect((await ask({ pages: 'x' })).status).toBe(400);
    expect((await ask({ pages: Array(OpenPagesRouter.MAX_PAGES + 1).fill({}) })).status).toBe(400);
  });

  it('answers nobody else', async () => {
    expect((await ask(undefined, {})).status).toBe(401);
    expect((await ask({ pages: [] }, {})).status).toBe(401);
  });
});
