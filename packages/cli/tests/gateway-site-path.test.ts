import http from 'http';
import { AddressInfo } from 'net';
import zlib from 'zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EdgeProtection, TenantRecord, TenantRoute, TenantRouteMap, GatewayTarget } from '@fromcode119/core';
import { PlatformGateway } from '@cli/services/platform-gateway';

const main = TenantRecord.from({ id: 'main', slug: 'main', primary_host: 'example.com', state: 'active', kind: 'site', circle_id: 'c1' });
const german = TenantRecord.from({ id: 'de', slug: 'de', primary_host: 'de.example.com', state: 'active', kind: 'site', public_address: 'example.com/de', circle_id: 'c1' });
const plain = TenantRouteMap.fromJson(TenantRouteMap.build([main, german], {}).toJSON());
let map = plain;
const PAGE = '<!DOCTYPE html><html lang="de"><head><link rel="canonical" href="https://de.example.com/preise"><meta property="og:url" content="https://de.example.com/"><style>a{background:url(/uploads/a.png)}</style>'
  + '<script src="/fc-runtime/r.js"></script></head><body><a href="/preise">x</a><a href="/">h</a><a href="https://other.test/a">o</a><img src="/uploads/b.png" srcset="/uploads/b.png 1x, /uploads/c.png 2x"></body></html>';

let app: http.Server;
let gateway: PlatformGateway;
let seen: { url?: string; headers: http.IncomingHttpHeaders };

const ask = (path: string, headers: Record<string, string> = {}) => new Promise<{ status?: number; headers: http.IncomingHttpHeaders; body: Buffer }>((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: gateway.listener!.port, path, headers: { host: 'example.com', 'x-forwarded-proto': 'https', ...headers } }, (res) => {
    const parts: Buffer[] = [];
    res.on('data', (part) => parts.push(part)).on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
  }).on('error', reject);
});

describe('a site shown under a path of another site', () => {
  beforeAll(async () => {
    app = http.createServer((req, res) => {
      seen = { url: req.url, headers: req.headers };
      if (req.url === '/account') { res.writeHead(302, { location: '/login?next=/account', 'set-cookie': ['fc=1; Path=/; HttpOnly', 'b=2; Domain=de.example.com; Path=/'] }); res.end(); return; }
      if (req.url === '/file.json') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"href":"/preise"}'); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(PAGE);
    }).listen(0);
    const target = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
    Object.assign(process.env, { PORT: '0', FRONTEND_TARGET_URL: target, API_TARGET_URL: target });
    gateway = new PlatformGateway({ watch: () => undefined, unwatch: () => undefined, refresh: async () => map, resolveMap: async () => map, current: plain, enabled: true, ageMs: 0 } as any);
    gateway.start();
    await gateway.listener!.listening;
  });
  afterAll(async () => { await gateway.stop(0); app.close(); });

  it('reaches the app as an ordinary site on its own host', async () => {
    await ask('/de/preise?a=1', { origin: 'https://example.com', referer: 'https://example.com/de/start?x=1' });
    expect(seen.url).toBe('/preise?a=1');
    expect(seen.headers).toMatchObject({ host: 'de.example.com', 'x-forwarded-host': 'de.example.com', origin: 'https://de.example.com', referer: 'https://de.example.com/start?x=1' });
    await ask('/de');
    expect(seen.url).toBe('/');
  });

  it('hands on its own cookie where the host\'s own site has one of the same name', async () => {
    await ask('/de/preise', { cookie: 'seen=/preise; a=1; seen=/other; b=x=y' });
    expect(seen.headers.cookie).toBe('seen=/preise; a=1; b=x=y');
    await ask('/preise', { cookie: 'seen=1; seen=2' });
    expect(seen.headers.cookie).toBe('seen=1; seen=2');
  });

  it('keeps a page of another site on the same host a stranger', async () => {
    await ask('/de/api/orders', { origin: 'https://example.com', referer: 'https://example.com/shop', 'sec-fetch-site': 'same-origin' });
    expect(seen.headers).toMatchObject({ origin: 'https://example.com', referer: 'https://example.com/shop', 'sec-fetch-site': 'same-site' });
    await ask('/de/api/orders', { origin: 'https://example.com', 'sec-fetch-site': 'same-origin' });
    expect(seen.headers).toMatchObject({ origin: 'https://example.com', 'sec-fetch-site': 'same-site' });
  });

  it('keeps a page of the shown site a stranger to the host\'s own', async () => {
    await ask('/api/orders', { referer: 'https://example.com/de/preise', 'sec-fetch-site': 'same-origin' });
    expect(seen.headers['sec-fetch-site']).toBe('same-site');
    await ask('/api/orders', { referer: 'https://example.com/shop', 'sec-fetch-site': 'same-origin' });
    expect(seen.headers['sec-fetch-site']).toBe('same-origin');
  });

  it('is shown there only while the host belongs to a site of its circle', () => {
    const taken = TenantRecord.from({ id: 'x', slug: 'x', primary_host: 'example.com', state: 'active', kind: 'site', circle_id: 'c2' });
    expect(TenantRouteMap.build([taken, german], {}).siteAt('example.com', '/de')).toBeNull();
  });

  it('applies the shown site\'s own protection, to its own addresses', async () => {
    map = plain.withProtection(EdgeProtection.fromJson({ underAttack: ['de'], clearanceMinutes: 30, exemptPaths: ['/api/'], blockAttackPatterns: true, blockedPaths: ['/.env'] }));
    seen = { headers: {} };
    await ask('/de/preise');
    expect(seen.url).toBeUndefined();
    expect((await ask('/de/.env')).status).toBe(403);
    await ask('/de/api/health');
    expect(seen.url).toBe('/api/health');
    expect((await ask('/preise')).body.toString()).toBe(PAGE);
    // Addresses no URL parser accepts are still only paths.
    for (const odd of ['/de//', '//', '/de//evil.test/x']) await ask(odd);
    expect((await ask('/preise')).status).toBe(200);
    map = plain;
  });

  it('never stands in front of a console on the same host', () => {
    const routes = new TenantRouteMap([new TenantRoute('example.com', GatewayTarget.FRONTEND, 'main', '/de'), new TenantRoute('de.example.com', GatewayTarget.FRONTEND, 'de', '', '', '', false, 'example.com/de')]);
    expect(routes.siteAt('example.com', '/de/x')).toBeNull();
  });

  it('puts the path back in front of every address the page names, and only those of this site', async () => {
    const html = (await ask('/de')).body.toString();
    for (const wanted of ['<html data-fc-site-path="/de"', 'href="https://example.com/de/preise"', 'content="https://example.com/de"', 'url(/de/uploads/a.png)', 'src="/fc-runtime/r.js"', 'href="/de/preise"', 'href="/de"', 'href="https://other.test/a"', 'srcset="/de/uploads/b.png 1x, /de/uploads/c.png 2x"']) expect(html).toContain(wanted);
  });

  it('compresses for the visitor and leaves data as it is', async () => {
    const page = await ask('/de', { 'accept-encoding': 'gzip, br' });
    expect(page.headers['content-encoding']).toBe('br');
    expect(zlib.brotliDecompressSync(page.body).toString()).toContain('href="/de/preise"');
    expect((await ask('/de/file.json')).body.toString()).toBe('{"href":"/preise"}');
  });

  it('keeps redirects and cookies under the path', async () => {
    const answer = await ask('/de/account');
    expect(answer.headers.location).toBe('/de/login?next=/account');
    expect(answer.headers['set-cookie']).toEqual(['fc=1; Path=/de; HttpOnly', 'b=2; Path=/de']);
  });

  it('leaves the host\'s own site alone, also where a page only starts with the same letters', async () => {
    const page = await ask('/design');
    expect(seen).toMatchObject({ url: '/design', headers: { host: 'example.com' } });
    expect(page.body.toString()).toBe(PAGE);
  });

  it('sends the site\'s own host to the public address, and keeps its api there', async () => {
    const moved = await ask('/preise?a=1', { host: 'de.example.com' });
    expect([moved.status, moved.headers.location]).toEqual([308, 'https://example.com/de/preise?a=1']);
    expect((await ask('/api/health', { host: 'de.example.com' })).status).toBe(200);
  });
});
