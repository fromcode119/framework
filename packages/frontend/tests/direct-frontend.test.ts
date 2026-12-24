import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DirectCompression } from '@/direct/direct-compression';
import { DirectCookieJar } from '@/direct/direct-cookie-jar';
import { DirectPlanRequest } from '@/direct/direct-plan-request';
import { DirectRequestContext } from '@/direct/direct-request-context';
import { DirectNotFoundSignal } from '@/direct/direct-not-found-signal';
import { DirectRedirectSignal } from '@/direct/direct-redirect-signal';
import { DirectLocation } from '@/direct/direct-location';
import { DirectTrailingSlash } from '@/direct/direct-trailing-slash';
import { DirectStaticFiles } from '@/direct/direct-static-files';
import { DirectHeadersFunctions } from '@/direct/shims/direct-headers-functions';
import { DirectNavigationFunctions } from '@/direct/shims/direct-navigation-functions';
import { NextRequest } from '@/direct/shims/next-request';
import { NextResponse } from '@/direct/shims/next-response';

const { cookies, headers } = DirectHeadersFunctions;
const { notFound, permanentRedirect, redirect } = DirectNavigationFunctions;
import { ExportGlueGenerator } from '../../next-build-codegen/src/export-glue-generator';
import { StorefrontHeaderRules } from '../../../config/storefront-header-rules';

describe('the storefront without Next', () => {
  it('answers a plan only on the internal listener: a visitor sending the header gets the page', () => {
    const asking = new Headers({ 'x-fc-document-plan': '1' });
    expect(DirectPlanRequest.answered(asking, true)).toBe(true);
    expect(DirectPlanRequest.answered(asking, false)).toBe(false);
    expect(DirectPlanRequest.answered(new Headers(), true)).toBe(false);
    expect(DirectPlanRequest.answered(new Headers({ 'x-fc-document-plan': '0' }), true)).toBe(false);
    // The cache-key question is a plan question too: only the internal listener answers it.
    const asking_key = new Headers({ 'x-fc-document-plan': 'key' });
    expect(DirectPlanRequest.kind(asking_key, true)).toBe('key');
    expect(DirectPlanRequest.kind(asking_key, false)).toBeNull();
    expect(DirectPlanRequest.answered(asking_key, true)).toBe(false);
  });

  it('sends a path with a trailing slash to the one without it, as Next answered for each of these request lines', () => {
    const to = (line: string): string | null => DirectTrailingSlash.redirect(new NextRequest(`http://shop.test${line}`))?.headers.get('location') ?? null;
    expect(to('//evil.example/')).toBe('/evil.example');
    expect(to('/\\evil.example/')).toBe('/evil.example');
    expect(to('/%2F%2Fevil.example/')).toBe('/%2F%2Fevil.example');
    expect(to('///a//')).toBe('/a');
    expect(to('//evil.example//?x=1')).toBe('/evil.example?x=1');
    expect(to('/a//b/')).toBe('/a/b');
    expect(to('/a/%2E%2e/b/')).toBe('/b');
    expect(to('/x/?a=1&b=2&a=3')).toBe('/x?a=1&a=3&b=2');
    expect(to('/x/?x=a+b&flag&a[]=1')).toBe('/x?x=a%20b&flag=&a%5B%5D=1');
    expect(to('/x/?a=%E0%A4%A')).toBe('/x?a=%EF%BF%BD%25A');
    expect(to('/x/?')).toBe('/x');
    expect(to('/')).toBeNull();
    expect(to('//')).toBeNull();
    expect(to('/shop?a=/')).toBeNull();
    const answer = DirectTrailingSlash.redirect(new NextRequest('http://shop.test/shop/test-mug-1/?a=1'));
    expect(answer?.status).toBe(308);
    expect(answer?.headers.get('refresh')).toBe('0;url=/shop/test-mug-1?a=1');
    expect(answer?.headers.get('content-type')).toBeNull();
  });

  it('writes a redirect to its own site as a path and leaves one to another site alone', () => {
    const base = new URL('http://shop.test:8080/shop?x=1');
    expect(DirectLocation.relative('http://shop.test:8080/api/auth/circle/go?return=%2Fshop', base)).toBe('/api/auth/circle/go?return=%2Fshop');
    expect(DirectLocation.relative('/already/a/path?a=1#top', base)).toBe('/already/a/path?a=1#top');
    expect(DirectLocation.relative('https://example.com/x?y=1', base)).toBe('https://example.com/x?y=1');
    expect(DirectLocation.relative('http://shop.test:9090/x', base)).toBe('http://shop.test:9090/x');
  });

  it('reads cookies the way Next does, and decodes their values', () => {
    const jar = new DirectCookieJar('a=1; locale=bg%2DBG; broken; =x; b=%E0%A4%A');
    expect(jar.get('a')?.value).toBe('1');
    expect(jar.get('locale')?.value).toBe('bg-BG');
    expect(jar.get('b')?.value).toBe('%E0%A4%A');
    expect(jar.getAll().map((cookie) => cookie.name)).toEqual(['a', 'locale', 'b']);
    expect(jar.has('missing')).toBe(false);
  });

  it('gives cookies() and headers() the request in flight, and nothing outside one', async () => {
    const request = new NextRequest('http://shop.test/x?y=1', { headers: { cookie: 'userToken=abc', 'x-test': 'yes' } });
    await DirectRequestContext.run(request, async () => {
      expect((await cookies()).get('userToken')?.value).toBe('abc');
      expect((await headers()).get('x-test')).toBe('yes');
    });
    await expect(cookies()).rejects.toThrow(/request scope/);
    expect(request.nextUrl.searchParams.get('y')).toBe('1');
    expect(request.nextUrl.clone().pathname).toBe('/x');
  });

  it('turns redirect, permanentRedirect and notFound into signals the router answers', () => {
    expect(() => redirect('/a')).toThrow(DirectRedirectSignal);
    try { permanentRedirect('/b'); } catch (error) { expect((error as DirectRedirectSignal).status).toBe(308); }
    try { redirect('/c'); } catch (error) { expect((error as DirectRedirectSignal).status).toBe(307); }
    expect(() => notFound()).toThrow(DirectNotFoundSignal);
  });

  it('keeps what a proxy asks for apart from an answer', () => {
    expect(NextResponse.next().action).toBe('next');
    const rewrite = NextResponse.rewrite('http://shop.test/fc-document/shop');
    expect(rewrite.action).toBe('rewrite');
    expect(rewrite.rewriteTarget?.pathname).toBe('/fc-document/shop');
    const moved = NextResponse.redirect('http://shop.test/z', { status: 307, headers: { 'Cache-Control': 'no-store' } });
    expect(moved.status).toBe(307);
    expect(moved.headers.get('location')).toBe('http://shop.test/z');
    expect(moved.headers.get('cache-control')).toBe('no-store');
  });

  it('applies the header rules Next config carries, the later rule winning', () => {
    const page = Object.fromEntries(StorefrontHeaderRules.forPath('/shop').map((rule) => [rule.key, rule.value]));
    expect(page['X-Frame-Options']).toBe('SAMEORIGIN');
    expect(page['Cache-Control']).toBe('private, no-cache');
    const runtime = Object.fromEntries(StorefrontHeaderRules.forPath('/fc-runtime/runtime-abc.js').map((rule) => [rule.key, rule.value]));
    expect(runtime['Cache-Control']).toBe('public, max-age=31536000, immutable');
    const themeAsset = Object.fromEntries(StorefrontHeaderRules.forPath('/api/v1/themes/x/ui/font.woff2').map((rule) => [rule.key, rule.value]));
    expect(themeAsset['Cache-Control']).toBeUndefined();
    expect(themeAsset['X-Content-Type-Options']).toBe('nosniff');
    expect(StorefrontHeaderRules.forNext()).toHaveLength(6);
    // A person's own page is never kept, not even for the browser's Back after signing out.
    const cache = (path: string) => StorefrontHeaderRules.forPath(path).find((rule) => rule.key === 'Cache-Control')?.value;
    expect(['/account', '/account/orders', '/en/account/orders'].map(cache)).toEqual(Array(3).fill('private, no-store'));
    expect(cache('/accounting')).toBe('private, no-cache');
  });

  it('serves files under public/ only, with a type and a validator, and answers a repeat with 304', () => {
    const app = mkdtempSync(path.join(os.tmpdir(), 'direct-static-'));
    mkdirSync(path.join(app, 'public', 'brand'), { recursive: true });
    writeFileSync(path.join(app, 'public', 'brand', 'mark.svg'), '<svg/>');
    writeFileSync(path.join(app, 'secret.txt'), 'no');
    const files = new DirectStaticFiles(app);
    const hit = files.serve('/brand/mark.svg', new Request('http://x/brand/mark.svg'));
    expect(hit?.status).toBe(200);
    expect(hit?.headers.get('content-type')).toBe('image/svg+xml');
    const again = files.serve('/brand/mark.svg', new Request('http://x/brand/mark.svg', { headers: { 'if-none-match': hit!.headers.get('etag')! } }));
    expect(again?.status).toBe(304);
    expect(files.serve('/../secret.txt', new Request('http://x/'))).toBeNull();
    expect(files.serve('/brand/%2e%2e/%2e%2e/secret.txt', new Request('http://x/'))).toBeNull();
    expect(files.serve('/brand', new Request('http://x/brand'))).toBeNull();
    expect(files.serve('/brand/mark.svg', new Request('http://x/', { method: 'POST' }))).toBeNull();
  });

  it('gzips a large text answer for a client that accepts it, and leaves small, encoded and binary ones', () => {
    const big = Buffer.from('a'.repeat(5000));
    const headers = new Headers({ 'content-type': 'text/html; charset=utf-8' });
    const packed = DirectCompression.apply(big, headers, 'gzip, br', 'GET');
    expect(headers.get('content-encoding')).toBe('gzip');
    expect(gunzipSync(packed).equals(big)).toBe(true);
    expect(DirectCompression.apply(Buffer.from('small'), new Headers({ 'content-type': 'text/html', 'content-length': '5' }), 'gzip', 'GET').toString()).toBe('small');
    const plan = new Headers({ 'content-type': 'application/json', 'x-fc-document-plan': '1' });
    const planBody = Buffer.from(JSON.stringify({ plan: { padding: 'x'.repeat(4096) } }));
    expect(DirectCompression.apply(planBody, plan, 'gzip', 'GET')).toBe(planBody);
    expect(plan.get('content-encoding')).toBeNull();
    const undeclared = new Headers({ 'content-type': 'text/html; charset=utf-8' });
    const holding = DirectCompression.apply(Buffer.from('<p>held</p>'), undeclared, 'gzip', 'GET');
    expect([undeclared.get('content-encoding'), undeclared.get('vary'), gunzipSync(holding).toString()]).toEqual(['gzip', 'Accept-Encoding', '<p>held</p>']);
    const encoded = new Headers({ 'content-type': 'text/html', 'content-encoding': 'br' });
    expect(DirectCompression.apply(big, encoded, 'gzip', 'GET')).toBe(big);
    expect(DirectCompression.apply(big, new Headers({ 'content-type': 'image/png' }), 'gzip', 'GET')).toBe(big);
    expect(DirectCompression.apply(big, new Headers({ 'content-type': 'text/html' }), 'identity', 'GET')).toBe(big);
  });

  it('writes the named exports an alias is read by, from classes', () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), 'direct-glue-'));
    const out = path.join(dir, 'generated', 'next-headers.ts');
    ExportGlueGenerator.write(out, [
      path.join(dir, 'shims', 'a.ts') + '#Funcs.cookies=cookies',
      path.join(dir, 'shims', 'a.ts') + '#Funcs.headers=headers',
      path.join(dir, 'shims', 'req.ts') + '#Req',
    ]);
    const text = readFileSync(out, 'utf8');
    expect(text).toContain("import { Funcs } from '../shims/a';");
    expect(text).toContain('export const cookies = Funcs.cookies;');
    expect(text).toContain('export const headers = Funcs.headers;');
    expect(text).toContain('export { Req };');
    expect(() => ExportGlueGenerator.write(out, ['no-hash'])).toThrow(/is not/);
  });
});
