import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
import net from 'node:net';
import express from 'express';
import { ApiPathUtils, InternalServiceAuth, RouteConstants } from '@fromcode119/core';
import { ForwardedVisitor, LocalePackCopy, StorefrontDocumentPlanning } from '@fromcode119/document-plan';
import { DocumentPlanRouter } from '@api/routes/document-plan-router';

/** The storefront's front asks the api for a page's plan; nobody else may, and anything but a document is declined. */
describe('DocumentPlanRouter', () => {
  const previous = process.env[InternalServiceAuth.ENV_KEY];
  let server: http.Server;

  beforeAll(async () => {
    process.env[InternalServiceAuth.ENV_KEY] = 'document-plan-router-test-secret-0123456789';
    const app = express();
    // As the api sets it: the storefront calls from a private address, so the chain it forwards is believed.
    app.set('trust proxy', 'loopback');
    app.use(express.json());
    app.use(ApiPathUtils.versioned(''), new DocumentPlanRouter(app).router);
    server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  });
  afterEach(() => { vi.restoreAllMocks(); });
  afterAll(() => {
    server?.close();
    process.env[InternalServiceAuth.ENV_KEY] = previous;
  });

  const post = (body: unknown, headers: Record<string, string> = InternalServiceAuth.requestHeaders()) => fetch(
    `http://127.0.0.1:${(server.address() as net.AddressInfo).port}${ApiPathUtils.versioned(RouteConstants.SEGMENTS.INTERNAL_DOCUMENT_PLAN)}`,
    { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) },
  );

  it('answers a document as its plan, the site headers in the body', async () => {
    const planned = vi.spyOn(StorefrontDocumentPlanning, 'plan').mockResolvedValue({ document: { answer: { plan: { status: 200 } as never, render: null }, headers: { 'strict-transport-security': 'max-age=60' }, markdown: true } });
    const response = await post({ path: '/shop?x=1', headers: { host: 'shop.test', cookie: 'a=1' } });
    expect(response.status).toBe(200);
    expect(response.headers.get('x-fc-document-plan')).toBe('1');
    expect(response.headers.get('strict-transport-security')).toBeNull();
    expect(response.headers.get('cache-control')).toBe('no-store, no-transform');
    expect(await response.json()).toEqual({ plan: { status: 200 }, render: null, headers: { 'strict-transport-security': 'max-age=60' }, markdown: true });
    const [visitor, copy] = planned.mock.calls[0];
    expect([(visitor as ForwardedVisitor).url.href, (visitor as ForwardedVisitor).cookie('a')]).toEqual(['http://shop.test/shop?x=1', '1']);
    // The storefront's own packs: a framework page is titled as the storefront titles it.
    expect((copy as LocalePackCopy).t('en', 'frontend.frameworkPages.login.title')).toBe('Sign in');
  });

  it('plans for the visitor at the end of the chain the storefront forwards, never for an address in the body', async () => {
    const planned = vi.spyOn(StorefrontDocumentPlanning, 'plan').mockResolvedValue(null);
    await post({ path: '/', headers: { host: 'shop.test', 'x-forwarded-for': '203.0.113.9' }, address: '198.51.100.1' });
    await post({ path: '/', headers: { host: 'shop.test' } });
    expect(planned.mock.calls.map(([visitor]) => (visitor as ForwardedVisitor).context().address?.())).toEqual(['203.0.113.9', '127.0.0.1']);
  });

  it('answers the cache key alone when asked for the key', async () => {
    const planned = vi.spyOn(StorefrontDocumentPlanning, 'plan');
    const keyed = vi.spyOn(StorefrontDocumentPlanning, 'keyOrPlan').mockResolvedValueOnce({ document: { cacheKey: 'k', headers: { 'x-frame-options': 'DENY' }, markdown: false } }).mockResolvedValueOnce(null);
    const response = await post({ kind: 'key', path: '/shop', headers: { host: 'shop.test' } });
    expect([response.status, response.headers.get('x-fc-document-plan'), response.headers.get('x-frame-options')]).toEqual([200, 'key', null]);
    expect(await response.json()).toEqual({ cacheKey: 'k', headers: { 'x-frame-options': 'DENY' }, markdown: false });
    expect((await post({ kind: 'key', path: '/old', headers: { host: 'shop.test' } })).status).toBe(204);
    expect([keyed.mock.calls.length, planned.mock.calls.length]).toEqual([2, 0]);
  });

  it('answers the plan itself to a key call for a page no copy may serve', async () => {
    vi.spyOn(StorefrontDocumentPlanning, 'keyOrPlan').mockResolvedValue({ document: { answer: { plan: { status: 200 }, render: null }, headers: { 'x-frame-options': 'DENY' }, markdown: false } } as never);
    const response = await post({ kind: 'key', path: '/shop?q=x', headers: { host: 'shop.test' } });
    expect([response.status, response.headers.get('x-fc-document-plan')]).toEqual([200, '1']);
    expect(await response.json()).toEqual({ plan: { status: 200 }, render: null, headers: { 'x-frame-options': 'DENY' }, markdown: false });
  });

  it('begins the answer of a certain page before its plan is ready, only for a caller that asks', async () => {
    let ready = () => {};
    const document = { answer: { plan: { status: 200 } as never, render: null }, headers: { 'x-a': 'b' }, markdown: false };
    const planning = vi.spyOn(StorefrontDocumentPlanning, 'keyOrPlan').mockImplementation(async (_visitor, _copy, opened) => {
      opened?.({ 'x-a': 'b' });
      if (opened) await new Promise<void>((resolve) => { ready = resolve; });
      return { document };
    });
    const body = { kind: 'key', path: '/account', headers: { host: 'shop.test', cookie: 'a=1' } };
    const response = await post({ ...body, opening: true });
    expect(response.headers.get('x-fc-document-plan')).toBe('opened');
    expect(JSON.parse(Buffer.from(response.headers.get('x-fc-document-headers')!, 'hex').toString())).toEqual({ 'x-a': 'b' });
    ready();
    expect(await response.json()).toEqual({ plan: { status: 200 }, render: null, headers: { 'x-a': 'b' }, markdown: false });
    expect((await post(body)).headers.get('x-fc-document-plan')).toBe('1');
    // A plan that fails after the answer began is no plan, and never a page.
    planning.mockImplementation(async (_visitor, _copy, opened) => { opened?.({}); throw new Error('gone'); });
    expect(await (await post({ ...body, opening: true })).json()).toEqual({});
  });

  it('sends the dictionary once to a caller that says which it holds, and the plan whole to any other', async () => {
    const plan = { status: 200, translations: { nav: { home: 'Home' } } };
    vi.spyOn(StorefrontDocumentPlanning, 'plan').mockResolvedValue({ document: { answer: { plan, render: null }, headers: {}, markdown: false } } as never);
    const ask = async (dictionaries?: string[]) => (await post({ path: '/', headers: { host: 'shop.test' }, dictionaries })).json();
    expect((await ask()).plan).toEqual(plan);
    const first = await ask([]);
    expect([first.plan, first.dictionary.value]).toEqual([{ status: 200 }, plan.translations]);
    expect(first.dictionary.name).toMatch(/^[0-9a-f]{40}$/);
    expect((await ask([first.dictionary.name])).dictionary).toEqual({ name: first.dictionary.name });
    expect((await ask(['00'])).dictionary).toEqual(first.dictionary);
  });

  it('answers what the visitor is to get as it stands, for a plan and for a key alike', async () => {
    const answer = { status: 308, headers: { location: '/new' }, body: '', ownHeadersWin: false };
    vi.spyOn(StorefrontDocumentPlanning, 'plan').mockResolvedValue({ answer });
    vi.spyOn(StorefrontDocumentPlanning, 'keyOrPlan').mockResolvedValue({ answer });
    for (const kind of ['plan', 'key']) {
      const response = await post({ kind, path: '/old', headers: { host: 'shop.test' } });
      expect([response.status, response.headers.get('x-fc-document-plan'), response.headers.get('location')]).toEqual([200, 'answer', null]);
      expect(await response.json()).toEqual({ answer });
    }
  });

  it('declines what is no page here, and refuses what is not a request', async () => {
    vi.spyOn(StorefrontDocumentPlanning, 'plan').mockResolvedValue(null);
    expect((await post({ path: '/fc-document/x', headers: { host: 'shop.test' } })).status).toBe(204);
    expect((await post({ headers: { host: 'shop.test' } })).status).toBe(400);
    expect((await post({ path: 'http://elsewhere.test/', headers: {} })).status).toBe(400);
  });

  it('answers a failed plan as a failure, never as a page', async () => {
    vi.spyOn(StorefrontDocumentPlanning, 'plan').mockRejectedValue(new Error('api down'));
    expect((await post({ path: '/x', headers: { host: 'shop.test' } })).status).toBe(500);
  });

  it('answers nobody without the internal secret', async () => {
    expect((await post({ path: '/x', headers: {} }, {})).status).toBe(401);
    expect((await post({ path: '/x', headers: {} }, { [InternalServiceAuth.HEADER]: 'wrong' })).status).toBe(401);
  });
});
