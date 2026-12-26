import { describe, it, expect } from 'vitest';
import { IncomingMessage } from 'http';
import { ResponseCompressionPolicy } from '@core/security/response-compression-policy';
import { CookieConstants } from '@core/constants/cookie.constants';

const request = (headers: Record<string, string>, method = 'GET'): IncomingMessage =>
  ({ method, headers: { 'accept-encoding': 'gzip, br', ...headers } }) as unknown as IncomingMessage;

const big = 'x'.repeat(ResponseCompressionPolicy.MIN_COMPRESS_BYTES);

describe('ResponseCompressionPolicy', () => {
  it('compresses an anonymous GET that accepts gzip', () => {
    expect(ResponseCompressionPolicy.mayCompress(request({}))).toBe(true);
  });

  it('never compresses without gzip, or for anything but GET', () => {
    expect(ResponseCompressionPolicy.mayCompress(request({ 'accept-encoding': 'identity' }))).toBe(false);
    expect(ResponseCompressionPolicy.mayCompress(request({}, 'POST'))).toBe(false);
  });

  it('never compresses a request a browser sent with a session cookie', () => {
    expect(ResponseCompressionPolicy.mayCompress(request({ cookie: `${CookieConstants.AUTH_TOKEN}=session-value` }))).toBe(false);
  });

  it('compresses a session request only when the page\'s own script made it', () => {
    const cookie = `${CookieConstants.AUTH_TOKEN}=session-value`;
    const from = (site: string, dest: string) => ResponseCompressionPolicy.mayCompress(request({ cookie, 'sec-fetch-site': site, 'sec-fetch-dest': dest }));
    expect(from('same-origin', 'empty')).toBe(true);
    expect(from('cross-site', 'empty')).toBe(false);
    expect(from('same-site', 'empty')).toBe(false);
    expect(from('same-origin', 'image')).toBe(false);
    expect(from('none', 'document')).toBe(false);
  });

  it('compresses no session request that carries input, which a link could have put there', () => {
    const own = { cookie: `${CookieConstants.AUTH_TOKEN}=session-value`, 'sec-fetch-site': 'same-origin', 'sec-fetch-dest': 'empty' };
    const at = (url: string) => ResponseCompressionPolicy.mayCompress(Object.assign(request(own), { url }));
    expect(at('/words')).toBe(true);
    expect(at('/words?locale=bg')).toBe(true);
    expect(at('/words?locale=pt-PT')).toBe(true);
    expect(at('/orders?search=guess')).toBe(false);
    expect(at('/words?locale=bg&search=guess')).toBe(false);
    expect(at('/words?locale=somebodys-guess')).toBe(false);
  });

  it('treats a cleared session cookie as absent', () => {
    expect(ResponseCompressionPolicy.mayCompress(request({ cookie: `${CookieConstants.AUTH_TOKEN}=` }))).toBe(true);
  });

  it('compresses a bearer-token request, since no browser replays that header cross-site', () => {
    expect(ResponseCompressionPolicy.mayCompress(request({ authorization: 'Bearer abcdefghijklmnop' }))).toBe(true);
  });

  it('refuses a body that echoes the bearer token or a cookie value', () => {
    const secrets = ResponseCompressionPolicy.secrets(request({ authorization: 'Bearer abcdefghijklmnop', cookie: 'fc_csrf=csrf-value-123' }));
    expect(secrets).toEqual(['csrf-value-123', 'abcdefghijklmnop']);
    expect(ResponseCompressionPolicy.compressesBody(`${big}abcdefghijklmnop`, secrets)).toBe(false);
    expect(ResponseCompressionPolicy.compressesBody(`${big}csrf-value-123`, secrets)).toBe(false);
    expect(ResponseCompressionPolicy.compressesBody(big, secrets)).toBe(true);
  });

  it('leaves a body too small to pay for gzip alone', () => {
    expect(ResponseCompressionPolicy.compressesBody('{"a":1}', [])).toBe(false);
  });
});
