import { SystemConstants } from '@fromcode119/core';
import { RateLimitBucketUtils } from '@api/utils/rate-limit-bucket-utils';
import { RateLimitSettingsUtils } from '@api/utils/rate-limit-settings-utils';
import { createHmac } from 'crypto';
import http from 'node:http';
import net from 'node:net';
import { InProcessApiTransport } from '@fromcode119/document-plan';

const JWT_SECRET = 'rate-limit-test-secret';
process.env.JWT_SECRET = JWT_SECRET;
const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
const payload = Buffer.from(JSON.stringify({ sub: '1', exp: 4_102_444_800 })).toString('base64url');
const signature = createHmac('sha256', JWT_SECRET).update(`${header}.${payload}`).digest('base64url');
const TOKEN = `${header}.${payload}.${signature}`;

/** The storefront renderer: a container on the docker network, calling the API with no identity. */
const renderRequest = (overrides: Record<string, unknown> = {}) => ({
  ip: '172.18.0.7',
  method: 'GET',
  headers: {},
  socket: { remoteAddress: '::ffff:172.18.0.7' },
  path: '/v1/system/resolve',
  ...overrides,
});

/** A public visitor arriving through the edge proxy, which itself sits on the private network. */
const visitorRequest = (overrides: Record<string, unknown> = {}) => ({
  ip: '203.0.113.9',
  method: 'GET',
  headers: {},
  socket: { remoteAddress: '::ffff:172.18.0.2' },
  path: '/v1/system/resolve',
  ...overrides,
});

const settingsWith = (entries: Record<string, string>): Map<string, string> => new Map(Object.entries(entries));

describe('RateLimitBucketUtils — internal service bucket', () => {
  it('gives the storefront renderer its own bucket, keyed per calling service', () => {
    expect(RateLimitBucketUtils.resolveKey(renderRequest())).toBe('internal:172.18.0.7');
    expect(RateLimitBucketUtils.resolveLimit(renderRequest()))
      .toBe(Number(RateLimitSettingsUtils.DEFAULT_MAX_REQUESTS_INTERNAL));
  });

  it('keeps two internal services in separate buckets', () => {
    expect(RateLimitBucketUtils.resolveKey(renderRequest({ ip: '172.18.0.9', socket: { remoteAddress: '172.18.0.9' } })))
      .toBe('internal:172.18.0.9');
  });

  it('does NOT let the edge proxy launder a public visitor into the internal bucket', () => {
    expect(RateLimitBucketUtils.resolveKey(visitorRequest())).toBe('ip:203.0.113.9');
    expect(RateLimitBucketUtils.resolveLimit(visitorRequest()))
      .toBe(Number(RateLimitSettingsUtils.DEFAULT_MAX_REQUESTS));
  });

  it('ignores a header claiming to be an internal client', () => {
    const spoofed = visitorRequest({ headers: { 'x-framework-client': 'frontend-ssr', 'x-internal': 'true' } });
    expect(RateLimitBucketUtils.resolveKey(spoofed)).toBe('ip:203.0.113.9');
  });

  it('leaves token-bearing traffic in its own ip+token bucket', () => {
    const signedIn = renderRequest({ headers: { authorization: `Bearer ${TOKEN}` } });
    expect(RateLimitBucketUtils.resolveKey(signedIn)).toMatch(/^tok:172\.18\.0\.7:/);
    expect(RateLimitBucketUtils.resolveLimit(signedIn))
      .toBe(Number(RateLimitSettingsUtils.DEFAULT_MAX_REQUESTS_AUTHENTICATED));
  });

  it('does not grant fresh buckets to forged JWT-shaped strings', () => {
    const forged = visitorRequest({ headers: { authorization: 'Bearer aaaaaaaa.bbbbbbbb.cccccccc' } });
    expect(RateLimitBucketUtils.resolveKey(forged)).toBe('ip:203.0.113.9');
    expect(RateLimitBucketUtils.resolveLimit(forged))
      .toBe(Number(RateLimitSettingsUtils.DEFAULT_MAX_REQUESTS));
  });

  it('leaves the admin bootstrap groups untouched', () => {
    const bootstrap = renderRequest({ headers: { 'x-framework-client': 'admin-ui' }, path: '/v1/auth/status' });
    expect(RateLimitBucketUtils.resolveKey(bootstrap)).toBe('admin-bootstrap:172.18.0.7:auth-status');
  });

  it('honours a narrowed allowlist', () => {
    const settings = settingsWith({ [SystemConstants.META_KEY.RATE_LIMIT_INTERNAL_CLIENTS]: '172.18.0.7' });
    expect(RateLimitBucketUtils.resolveKey(renderRequest(), settings)).toBe('internal:172.18.0.7');
    expect(RateLimitBucketUtils.resolveKey(renderRequest({ ip: '172.18.0.8', socket: { remoteAddress: '172.18.0.8' } }), settings))
      .toBe('ip:172.18.0.8');
  });

  it('treats a CLEARED allowlist as "nothing is internal" instead of falling back to the seed', () => {
    const settings = settingsWith({ [SystemConstants.META_KEY.RATE_LIMIT_INTERNAL_CLIENTS]: '' });
    expect(RateLimitBucketUtils.isInternalServiceRequest(renderRequest(), settings)).toBe(false);
    expect(RateLimitBucketUtils.resolveKey(renderRequest(), settings)).toBe('ip:172.18.0.7');
    expect(RateLimitBucketUtils.resolveLimit(renderRequest(), settings))
      .toBe(Number(RateLimitSettingsUtils.DEFAULT_MAX_REQUESTS));
  });

  it('spends the operator-configured internal budget', () => {
    const settings = settingsWith({ [SystemConstants.META_KEY.RATE_LIMIT_MAX_INTERNAL]: '250' });
    expect(RateLimitBucketUtils.resolveLimit(renderRequest(), settings)).toBe(250);
  });
});

describe('RateLimitBucketUtils — calls the api makes to itself while planning a page', () => {
  /** A listener that answers with the bucket the request counts against. */
  const bucketListener = (request: http.IncomingMessage, response: http.ServerResponse) => {
    const asLimiterSeesIt = Object.assign(request, { ip: request.socket.remoteAddress, path: '/v1/system/resolve' });
    response.end(JSON.stringify({ key: RateLimitBucketUtils.resolveKey(asLimiterSeesIt), limit: RateLimitBucketUtils.resolveLimit(asLimiterSeesIt) }));
  };

  it('counts an in-process call against the visitor it plans for, with the renderer budget', async () => {
    let visitor = '203.0.113.9';
    const transport = new InProcessApiTransport(bucketListener, () => visitor);
    expect(await (await transport.fetch(`${InProcessApiTransport.BASE}/v1/system/resolve`, {})).json())
      .toEqual({ key: 'render:203.0.113.9', limit: Number(RateLimitSettingsUtils.DEFAULT_MAX_REQUESTS_INTERNAL) });
    visitor = '198.51.100.4';
    expect((await (await transport.fetch(`${InProcessApiTransport.BASE}/v1/system/resolve`, {})).json()).key).toBe('render:198.51.100.4');
    const signedIn = await (await transport.fetch(`${InProcessApiTransport.BASE}/v1/system/resolve`, { headers: { authorization: `Bearer ${TOKEN}` } })).json();
    expect(signedIn.key).toMatch(/^tok:198\.51\.100\.4:/);
  });

  it('cannot be claimed by a request that came over the network', async () => {
    const server = http.createServer(bucketListener);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const port = (server.address() as net.AddressInfo).port;
      const forged = await fetch(`http://127.0.0.1:${port}/v1/system/resolve`, {
        headers: { 'in-process-api-caller': '{"visitorAddress":"203.0.113.9"}', 'x-in-process': '1', 'x-forwarded-for': '203.0.113.9', visitoraddress: '203.0.113.9' },
      });
      const answer = await forged.json();
      expect(answer.key).not.toMatch(/^render:/);
      // Counted by its own socket peer, exactly as before; the forged visitor appears nowhere.
      expect(answer.key).toBe('internal:127.0.0.1');
      expect(JSON.stringify(answer)).not.toContain('203.0.113.9');
    } finally {
      server.close();
    }
  });

  it('reads the mark only from the socket the transport made', () => {
    expect(InProcessApiTransport.callerOf({ socket: { visitorAddress: '203.0.113.9', [Symbol('in-process api caller')]: { visitorAddress: '203.0.113.9' } } })).toBeNull();
    expect(InProcessApiTransport.callerOf(null)).toBeNull();
  });
});
