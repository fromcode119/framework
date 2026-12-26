import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import express from 'express';
import { ApiPathUtils, InternalServiceAuth, RouteConstants, SiteContentRevision, StorefrontRendererRefreshService } from '@fromcode119/core';
import { ContentRevisionsRouter } from '@api/routes/content-revisions-router';

/** Which sites changed is the storefront's to ask, in one question, and nobody else's. */
describe('ContentRevisionsRouter', () => {
  const previous = process.env[InternalServiceAuth.ENV_KEY];
  let server: http.Server;

  beforeAll(async () => {
    process.env[InternalServiceAuth.ENV_KEY] = 'content-revisions-router-test-secret-0123456789';
    const sites: Record<string, string> = { 'a.example': 'a', 'b.example': 'b' };
    const app = express();
    app.use(ApiPathUtils.versioned(''), new ContentRevisionsRouter({ resolveByHost: async (host: string) => (sites[host] ? { id: sites[host] } : null) } as any).router);
    server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  });
  afterAll(() => {
    server?.close();
    process.env[InternalServiceAuth.ENV_KEY] = previous;
  });

  const get = (query: string, headers: Record<string, string> = InternalServiceAuth.requestHeaders()) =>
    fetch(`http://127.0.0.1:${(server.address() as net.AddressInfo).port}${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_CONTENT_REVISIONS)}?${query}`, { headers });

  it('answers each site asked about, under the name it was asked by, and moves only for the one that changed', async () => {
    const before = (await (await get('host=a.example&host=b.example:8080&host=nobody.example')).json()).revisions;
    expect(Object.keys(before)).toEqual(['a.example', 'b.example:8080']);
    SiteContentRevision.bump('a');
    const after = (await (await get('host=a.example&host=b.example:8080')).json()).revisions;
    expect(after['a.example']).not.toBe(before['a.example']);
    expect(after['b.example:8080']).toBe(before['b.example:8080']);
  });

  it('answers one site, and none', async () => {
    expect(Object.keys((await (await get('host=a.example')).json()).revisions)).toEqual(['a.example']);
    expect((await (await get('')).json()).revisions).toEqual({});
  });

  it('says that something was installed, although no site changed', async () => {
    const before = await (await get('host=a.example')).json();
    await StorefrontRendererRefreshService.afterExtensionsChanged('a theme');
    const after = await (await get('host=a.example')).json();
    expect(after).toEqual({ revisions: before.revisions, installs: before.installs + 1 });
  });

  it('answers nobody else', async () => {
    expect((await get('host=a.example', {})).status).toBe(401);
  });
});
