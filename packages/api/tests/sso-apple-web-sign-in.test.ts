import { afterEach, describe, expect, it, vi } from 'vitest';
import * as jwt from 'jsonwebtoken';
import { generateKeyPairSync } from 'crypto';
import { SsoOauthProvider } from '@api/controllers/auth/sso/enums/sso-oauth-provider.enum';
import { SsoOauthClient } from '@api/controllers/auth/sso/sso-oauth-client';
import { AppleClientSecret } from '@api/controllers/auth/sso/apple-client-secret';
import { SsoCallbackRouteUtils } from '@api/utils/sso-callback-route-utils';

/**
 * "Continue with Apple" on a website: Apple's redirect sign-in. Its client secret is a token the site
 * signs with its own key, it answers with a form POST, and only its id token says who signed in.
 */
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const config = { clientId: 'com.example.app', servicesId: 'com.example.web', teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey: pem };
const idToken = (claims: Record<string, unknown>) => jwt.sign(
  { aud: 'com.example.web', iss: 'https://appleid.apple.com', email: 'Maria@Example.com', email_verified: 'true', nonce: 'n-1', ...claims },
  'irrelevant', { expiresIn: '5m' },
);

afterEach(() => vi.unstubAllGlobals());

describe('Apple website sign-in', () => {
  it('is offered only with a Services ID, team, key ID and a readable key', () => {
    expect(new SsoOauthClient(SsoOauthProvider.APPLE, config).configured).toBe(true);
    expect(new SsoOauthClient(SsoOauthProvider.APPLE, { clientId: 'com.example.app' }).configured).toBe(false);
    expect(new SsoOauthClient(SsoOauthProvider.APPLE, { ...config, privateKey: 'not a key' }).configured).toBe(false);
  });

  it('takes a key whose line breaks were lost in a single-line field', () => {
    const flattened = pem.replace(/\n/g, ' ');
    expect(new SsoOauthClient(SsoOauthProvider.APPLE, { ...config, privateKey: flattened }).configured).toBe(true);
  });

  it('asks for a form POST answer with the Services ID and a nonce instead of PKCE', () => {
    const url = new URL(new SsoOauthClient(SsoOauthProvider.APPLE, config).authorizationUrl('https://site.example/api/auth/sso/apple/callback', 'st', 'ch', 'n-1'));
    expect(url.origin + url.pathname).toBe('https://appleid.apple.com/auth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      response_type: 'code', client_id: 'com.example.web', redirect_uri: 'https://site.example/api/auth/sso/apple/callback',
      scope: 'name email', state: 'st', response_mode: 'form_post', nonce: 'n-1',
    });
  });

  it('signs its client secret with the key, for the team, key and Services ID', () => {
    const secret = new AppleClientSecret('TEAM123456', 'KEY1234567', 'com.example.web', pem).sign();
    const verified: any = jwt.verify(secret, publicKey, { algorithms: ['ES256'] });
    expect(verified).toMatchObject({ iss: 'TEAM123456', sub: 'com.example.web', aud: 'https://appleid.apple.com' });
    expect((jwt.decode(secret, { complete: true }) as any).header).toMatchObject({ alg: 'ES256', kid: 'KEY1234567' });
  });

  it('exchanges the code with the signed secret, and takes the name Apple posted the first time', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ access_token: 'at', id_token: idToken({}) }) }));
    vi.stubGlobal('fetch', fetchMock);
    const identity = await new SsoOauthClient(SsoOauthProvider.APPLE, config).identify('code-1', 'https://site.example/cb', 'v', { firstName: 'Мария', lastName: 'Петрова' }, 'n-1');
    expect(identity).toMatchObject({ email: 'maria@example.com', emailVerified: true, firstName: 'Мария', lastName: 'Петрова' });
    const body = new URLSearchParams(String((fetchMock.mock.calls[0] as any)[1].body));
    expect(body.get('client_id')).toBe('com.example.web');
    expect(body.get('code_verifier')).toBeNull();
    expect((jwt.decode(String(body.get('client_secret'))) as any)?.sub).toBe('com.example.web');
  });

  it('refuses an id token from another issuer or for another client', async () => {
    const run = (claims: Record<string, unknown>) => {
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id_token: idToken(claims) }) })));
      return new SsoOauthClient(SsoOauthProvider.APPLE, config).identify('c', 'u', 'v', {}, 'n-1');
    };
    await expect(run({ iss: 'https://evil.example' })).rejects.toThrow(/issuer/);
    await expect(run({ aud: 'com.example.app' })).rejects.toThrow(/different application/);
  });

  it('refuses an id token whose nonce is not the one this sign-in sent', async () => {
    const run = (claims: Record<string, unknown>) => {
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id_token: idToken(claims) }) })));
      return new SsoOauthClient(SsoOauthProvider.APPLE, config).identify('c', 'u', 'v', {}, 'n-1');
    };
    await expect(run({ nonce: 'from-another-browser' })).rejects.toThrow(/does not belong/);
    await expect(run({ nonce: undefined })).rejects.toThrow(/does not belong/);
  });

  it('lets only a POST-answering provider past CSRF at its callback', () => {
    expect(SsoCallbackRouteUtils.isPostedCallback('POST', '/api/auth/sso/apple/callback')).toBe(true);
    expect(SsoCallbackRouteUtils.isPostedCallback('POST', '/api/v1/auth/sso/apple/callback')).toBe(true);
    expect(SsoCallbackRouteUtils.isPostedCallback('POST', '/api/auth/sso/google/callback')).toBe(false);
    expect(SsoCallbackRouteUtils.isPostedCallback('GET', '/api/auth/sso/apple/callback')).toBe(false);
    expect(SsoCallbackRouteUtils.isPostedCallback('POST', '/api/auth/login')).toBe(false);
  });
});
