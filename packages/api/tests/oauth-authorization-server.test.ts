import { describe, expect, it, vi } from 'vitest';
import { createHash, createHmac } from 'crypto';
import { McpTokenLookupService } from '@api/controllers/mcp/mcp-token-lookup-service';
import { McpTokenService } from '@api/controllers/mcp/mcp-token-service';
import { McpTokenStore } from '@api/controllers/mcp/mcp-token-store';
import { McpTokenView } from '@api/controllers/mcp/mcp-token-view';
import { OAuthAuthorizationCode } from '@api/controllers/oauth/oauth-authorization-code';
import { OAuthAuthorizationRequest } from '@api/controllers/oauth/oauth-authorization-request';
import { OAuthClientRegistry } from '@api/controllers/oauth/oauth-client-registry';
import { OAuthCodeStore } from '@api/controllers/oauth/oauth-code-store';
import { OAuthError } from '@api/controllers/oauth/oauth-error';
import { OAuthPkce } from '@api/controllers/oauth/oauth-pkce';
import { OAuthRedirectUri } from '@api/controllers/oauth/oauth-redirect-uri';
import { OAuthScopeCatalog } from '@api/controllers/oauth/oauth-scope-catalog';
import { OAuthTokenExchange } from '@api/controllers/oauth/oauth-token-exchange';

/** A `_system_meta` stand-in: one platform partition, which is where codes and keys live. */
const buildDb = () => {
  const rows = new Map<string, any>();
  return {
    rows,
    insert: vi.fn(async (_t: string, row: any) => { rows.set(row.key, row); return row; }),
    findOne: vi.fn(async (_t: string, where: any) => rows.get(where.key) || null),
    update: vi.fn(async (_t: string, where: any, patch: any) => { const row = rows.get(where.key); if (!row) return null; rows.set(where.key, { ...row, ...patch }); return rows.get(where.key); }),
    delete: vi.fn(async (_t: string, where: any) => rows.delete(where.key)),
    withPlatformAdmin: <T>(fn: () => Promise<T>) => fn(),
    withTenant: <T>(_id: string, fn: () => Promise<T>) => fn(),
  };
};

/** The grant signer's contract, with a real MAC so tampering is caught the way the JWT signer catches it. */
const signer = {
  async generateGrantToken(claims: { userId: string | number; purpose: string; scope: string }) {
    return createHmac('sha256', 'test-secret').update(`${claims.userId}|${claims.purpose}|${claims.scope}`).digest('base64url');
  },
  async verifyGrantToken(token: string, expected: { userId: string | number; purpose: string; scope: string }) {
    return token === await signer.generateGrantToken(expected);
  },
};

const scopes = new OAuthScopeCatalog({
  toolNames: () => ['ledger.invoices.list', 'ledger.invoices.get', 'content.pages.list'],
  tools: () => [],
  extensionName: (slug) => (slug === 'ledger' ? 'Ledger' : ''),
});
const ISSUER = 'https://portal.example.com';
const verifier = 'v'.repeat(43) + 'abcdef';
const challenge = createHash('sha256').update(verifier).digest('base64url');

const registered = async () => new OAuthClientRegistry(signer).register({ client_name: 'Books', redirect_uris: ['http://127.0.0.1/callback'] });
const params = (clientId: string, extra: Record<string, string> = {}) => ({
  response_type: 'code', client_id: clientId, redirect_uri: 'http://127.0.0.1:53111/callback',
  code_challenge: challenge, code_challenge_method: 'S256', scope: 'ledger.*', state: 's1', ...extra,
});
const codeFor = (clientId: string, overrides: Partial<Record<string, unknown>> = {}) => new OAuthAuthorizationCode(
  7, 'acme', clientId, 'Books', 'ref1234567890abc', 'http://127.0.0.1:53111/callback', challenge, ['ledger.*'], '',
  Number(overrides.expiresAt ?? Date.now() + 60_000),
);

describe('OAuthRedirectUri', () => {
  it('accepts https and loopback http only', () => {
    expect(OAuthRedirectUri.isAcceptable('https://app.example.com/cb')).toBe(true);
    expect(OAuthRedirectUri.isAcceptable('http://127.0.0.1/cb')).toBe(true);
    expect(OAuthRedirectUri.isAcceptable('http://[::1]:9000/cb')).toBe(true);
    expect(OAuthRedirectUri.isAcceptable('http://evil.example.com/cb')).toBe(false);
    expect(OAuthRedirectUri.isAcceptable('https://app.example.com/cb#frag')).toBe(false);
    expect(OAuthRedirectUri.isAcceptable('javascript:alert(1)')).toBe(false);
  });

  it('lets only the PORT of a loopback address differ from what was registered', () => {
    expect(OAuthRedirectUri.matches('http://127.0.0.1/callback', 'http://127.0.0.1:53111/callback')).toBe(true);
    expect(OAuthRedirectUri.matches('http://127.0.0.1/callback', 'http://127.0.0.1:53111/other')).toBe(false);
    expect(OAuthRedirectUri.matches('http://127.0.0.1/callback', 'http://localhost:53111/callback')).toBe(false);
    expect(OAuthRedirectUri.matches('https://app.example.com/cb', 'https://app.example.com:8443/cb')).toBe(false);
    expect(OAuthRedirectUri.matches('https://app.example.com/cb', 'https://app.example.com/cb/x')).toBe(false);
    expect(OAuthRedirectUri.matches('https://app.example.com/cb', 'https://app.example.com/cb')).toBe(true);
  });
});

describe('OAuthPkce', () => {
  it('verifies S256 and nothing weaker', () => {
    expect(OAuthPkce.verify(verifier, challenge)).toBe(true);
    expect(OAuthPkce.verify(`${verifier}x`, challenge)).toBe(false);
    expect(OAuthPkce.verify(verifier, verifier.slice(0, 43))).toBe(false);
    expect(OAuthPkce.verify('short', challenge)).toBe(false);
  });
});

describe('OAuthClientRegistry', () => {
  it('issues a sealed client id that resolves back to the registration', async () => {
    const { clientId, client } = await registered();
    expect((await new OAuthClientRegistry(signer).resolve(clientId))?.name).toBe(client.name);
  });

  it('refuses an id whose name or addresses were edited', async () => {
    const { clientId } = await registered();
    const [, seal] = [clientId.slice(0, clientId.indexOf('.')), clientId.slice(clientId.indexOf('.') + 1)];
    const forged = `${Buffer.from(JSON.stringify({ n: 'Books', r: ['https://evil.example.com/cb'] })).toString('base64url')}.${seal}`;
    expect(await new OAuthClientRegistry(signer).resolve(forged)).toBeNull();
  });

  it('refuses registration with a non-loopback http address or a client secret method', async () => {
    await expect(new OAuthClientRegistry(signer).register({ client_name: 'X', redirect_uris: ['http://evil.example.com/cb'] })).rejects.toBeInstanceOf(OAuthError);
    await expect(new OAuthClientRegistry(signer).register({ client_name: 'X', redirect_uris: ['http://127.0.0.1/cb'], token_endpoint_auth_method: 'client_secret_basic' })).rejects.toBeInstanceOf(OAuthError);
  });
});

describe('OAuthAuthorizationRequest', () => {
  const parse = (p: Record<string, string>) => OAuthAuthorizationRequest.parse(p, new OAuthClientRegistry(signer), scopes, ISSUER, {});

  it('accepts a well-formed request', async () => {
    const { clientId } = await registered();
    const request = await parse(params(clientId));
    expect(request.scopes).toEqual(['ledger.*']);
    expect(request.redirectUri).toBe('http://127.0.0.1:53111/callback');
  });

  it('refuses an unregistered return address, a missing PKCE challenge, and plain PKCE', async () => {
    const { clientId } = await registered();
    await expect(parse(params(clientId, { redirect_uri: 'http://127.0.0.1:1/elsewhere' }))).rejects.toMatchObject({ description: expect.stringMatching(/return address/) });
    await expect(parse(params(clientId, { code_challenge: '' }))).rejects.toBeInstanceOf(OAuthError);
    await expect(parse(params(clientId, { code_challenge_method: 'plain' }))).rejects.toBeInstanceOf(OAuthError);
  });

  it('refuses no scope, an unknown scope, and a resource on another origin', async () => {
    const { clientId } = await registered();
    await expect(parse(params(clientId, { scope: '' }))).rejects.toMatchObject({ code: expect.objectContaining({ value: 'invalid_scope' }) });
    await expect(parse(params(clientId, { scope: 'ledger.* billing.*' }))).rejects.toMatchObject({ code: expect.objectContaining({ value: 'invalid_scope' }) });
    await expect(parse(params(clientId, { resource: 'https://other.example.com/api/mcp' }))).rejects.toMatchObject({ code: expect.objectContaining({ value: 'invalid_target' }) });
    expect((await parse(params(clientId, { resource: `${ISSUER}/api/mcp` }))).resource).toBe(`${ISSUER}/api/mcp`);
  });
});

describe('OAuthTokenExchange', () => {
  const setup = () => {
    const db = buildDb();
    const tokens = new McpTokenService(new McpTokenStore(db));
    const codes = new OAuthCodeStore(db);
    return { db, tokens, codes, exchange: new OAuthTokenExchange(codes, tokens) };
  };
  const body = (code: string, clientId: string, extra: Record<string, string> = {}) => ({
    grant_type: 'authorization_code', code, client_id: clientId, redirect_uri: 'http://127.0.0.1:53111/callback', code_verifier: verifier, ...extra,
  });

  it('turns a code into a site-bound key with the approved scopes, marked with the app', async () => {
    const { db, codes, exchange } = setup();
    const code = await codes.issue(codeFor('client-a'));
    const answer = await exchange.exchange(body(code, 'client-a'));
    expect(answer).toMatchObject({ token_type: 'Bearer', scope: 'ledger.*' });
    const record = await new McpTokenLookupService(new McpTokenStore(db), async () => []).find(answer.access_token);
    expect(record).toMatchObject({ userId: 7, tenantId: 'acme', scopes: ['ledger.*'] });
    expect(record?.client?.name).toBe('Books');
  });

  it('redeems a code once only', async () => {
    const { codes, exchange } = setup();
    const code = await codes.issue(codeFor('client-a'));
    await exchange.exchange(body(code, 'client-a'));
    await expect(exchange.exchange(body(code, 'client-a'))).rejects.toMatchObject({ code: expect.objectContaining({ value: 'invalid_grant' }) });
  });

  it('refuses a wrong verifier, another client, another redirect, an expired code — and burns the code', async () => {
    const { codes, exchange } = setup();
    const wrong = await codes.issue(codeFor('client-a'));
    await expect(exchange.exchange(body(wrong, 'client-a', { code_verifier: 'w'.repeat(50) }))).rejects.toBeInstanceOf(OAuthError);
    await expect(exchange.exchange(body(wrong, 'client-a'))).rejects.toBeInstanceOf(OAuthError);
    await expect(exchange.exchange(body(await codes.issue(codeFor('client-a')), 'client-b'))).rejects.toBeInstanceOf(OAuthError);
    await expect(exchange.exchange(body(await codes.issue(codeFor('client-a')), 'client-a', { redirect_uri: 'http://127.0.0.1:1/callback' }))).rejects.toBeInstanceOf(OAuthError);
    await expect(exchange.exchange(body(await codes.issue(codeFor('client-a', { expiresAt: Date.now() - 1 })), 'client-a'))).rejects.toBeInstanceOf(OAuthError);
  });

  it('replaces the key an app already holds from the same person on the same site, and revoking ends it', async () => {
    const { db, codes, tokens, exchange } = setup();
    const lookup = new McpTokenLookupService(new McpTokenStore(db), async () => []);
    const first = await exchange.exchange(body(await codes.issue(codeFor('client-a')), 'client-a'));
    const second = await exchange.exchange(body(await codes.issue(codeFor('client-a')), 'client-a'));
    expect(await lookup.find(first.access_token)).toBeNull();
    const listed = (await tokens.list(new McpTokenView(null, true))).filter((t) => t.client);
    expect(listed).toHaveLength(1);
    expect(await tokens.revoke(listed[0].tokenId, new McpTokenView('acme', false))).toBe(true);
    expect(await lookup.find(second.access_token)).toBeNull();
  });
});
