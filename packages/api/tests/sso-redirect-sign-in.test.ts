import { afterEach, describe, expect, it, vi } from 'vitest';
import { CookieConstants, SiteBaseUrl, SystemConstants } from '@fromcode119/core';
import { AuthControllerSsoEmail } from '@api/controllers/auth/auth-controller-sso-email';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';
import { SsoSignInError } from '@api/controllers/auth/sso/enums/sso-sign-in-error.enum';
import { SsoIdentity } from '@api/controllers/auth/sso/sso-identity';
import { SsoOauthClientFactory } from '@api/controllers/auth/sso/sso-oauth-client-factory';
import { SsoOauthState } from '@api/controllers/auth/sso/sso-oauth-state';
import { PendingSignupWorkspace } from '@api/services/tenants/pending-signup-workspace';

/**
 * Social sign-in: the redirect round trip and the one account rule every SSO login shares.
 *
 * The account rule is the security-critical part. An email address joins a provider identity to an
 * account here, so an address the provider did not verify must never sign anybody in — before this,
 * `ssoLogin` signed an EXISTING account in whatever the provider said about the address.
 */

/** Grants that behave like the real ones: valid only for the exact claims they were minted for. */
const grants = {
  generateGrantToken: vi.fn(async (claims: any) => JSON.stringify(claims)),
  verifyGrantToken: vi.fn(async (token: string, expected: any) => {
    try {
      const claims = JSON.parse(token);
      return claims.userId === expected.userId && claims.purpose === expected.purpose && claims.scope === expected.scope;
    } catch {
      return false;
    }
  }),
  hashPassword: vi.fn(async () => 'hashed'),
};

class DatabaseStub {
  readonly inserted: any[] = [];
  constructor(private readonly users: any[] = []) {}
  async findOne(table: string, where: any) {
    return table === SystemConstants.TABLE.USERS ? this.users.find((user) => user.email === where.email) ?? null : null;
  }
  async insert(table: string, row: any) {
    const created = { id: 99, ...row };
    this.inserted.push({ table, row });
    return created;
  }
}

const controller = (db = new DatabaseStub()) => {
  const manager: any = { db, hooks: { call: vi.fn(), emit: vi.fn(), on: vi.fn() }, writeLog: vi.fn(async () => undefined) };
  const instance = new AuthControllerSsoEmail(manager, grants as any);
  const self = instance as any;
  vi.spyOn(self, 'getSettingBoolean').mockResolvedValue(true);
  vi.spyOn(self, 'isFrontendAuthEnabledForRequest').mockResolvedValue(true);
  vi.spyOn(self, 'isFrontendRegistrationEnabledForRequest').mockResolvedValue(true);
  vi.spyOn(self, 'getUserAccountStatus').mockResolvedValue(AccountStatus.ACTIVE);
  for (const name of ['setUserAccountStatus', 'setForcePasswordReset', 'pushPasswordHistory', 'upsertMeta', 'setEmailVerified']) {
    vi.spyOn(self, name).mockResolvedValue(undefined);
  }
  vi.spyOn(self, 'getFrontendBaseUrl').mockResolvedValue('https://shop.example');
  vi.spyOn(self, 'isTwoFactorEnabled').mockResolvedValue(false);
  return { instance, self, manager, db };
};

const request = (query: Record<string, string> = {}, cookies: Record<string, string> = {}, provider = 'google') => ({
  params: { provider },
  query,
  cookies,
  headers: { host: 'shop.example', 'user-agent': 'test' },
  get: (name: string) => (name.toLowerCase() === 'host' ? 'shop.example' : undefined),
  path: `/api/auth/sso/${provider}/callback`,
  protocol: 'https',
  secure: true,
  ip: '127.0.0.1',
  socket: { remoteAddress: '127.0.0.1' },
});

const response = () => ({
  cookie: vi.fn(),
  clearCookie: vi.fn(),
  redirect: vi.fn(),
  status: vi.fn().mockReturnThis(),
  json: vi.fn(),
});

const redirectedTo = (res: any): URL => new URL(res.redirect.mock.calls[0][1], 'https://shop.example');

/** A started sign-in: the cookie `start` would have set, for `provider`, returning to `returnTo`. */
const startedCookie = async (provider = 'google', returnTo = '/account', errorTo = '/login') => {
  const state = SsoOauthState.begin(returnTo, errorTo, `https://shop.example/api/auth/sso/${provider}/callback`);
  const grant = await grants.generateGrantToken({ userId: provider, purpose: SsoOauthState.PURPOSE, scope: state.scope(provider, null) });
  return { state, cookie: state.serialize(grant) };
};

const fakeClient = (identity: SsoIdentity) => ({
  configured: true,
  authorizationUrl: vi.fn(() => 'https://provider.example/authorize?x=1'),
  identify: vi.fn(async () => identity),
});

afterEach(() => vi.restoreAllMocks());

describe('the account a provider identity signs into', () => {
  const existing = { id: 7, email: 'owner@example.com', roles: ['customer'] };

  it('refuses an address the provider did not verify, even when the account exists', async () => {
    const { self } = controller(new DatabaseStub([existing]));
    const outcome = await self.resolveSsoAccount(request(), new SsoIdentity('owner@example.com', false), 'google');
    expect(outcome).toBe(SsoSignInError.UNVERIFIED_EMAIL);
  });

  it('signs the existing account in for a verified address, without creating another', async () => {
    const { self, db } = controller(new DatabaseStub([existing]));
    const outcome = await self.resolveSsoAccount(request(), new SsoIdentity('owner@example.com', true), 'google');
    expect(outcome).toBe(existing);
    expect(db.inserted).toHaveLength(0);
  });

  it('creates a customer for a new verified address, never with roles the provider supplies', async () => {
    const { self, db, manager } = controller();
    const outcome = await self.resolveSsoAccount(request(), new SsoIdentity('new@example.com', true, 'Ana', 'Petrova'), 'github');
    expect(outcome.id).toBe(99);
    expect(db.inserted[0].row).toMatchObject({ email: 'new@example.com', roles: ['customer'], firstName: 'Ana', lastName: 'Petrova' });
    expect(manager.hooks.emit).toHaveBeenCalledWith('auth:user:registered', expect.objectContaining({ email: 'new@example.com' }));
  });

  it('does not create an account where registration is closed', async () => {
    const { self, db } = controller();
    vi.spyOn(self, 'isFrontendRegistrationEnabledForRequest').mockResolvedValue(false);
    const outcome = await self.resolveSsoAccount(request(), new SsoIdentity('new@example.com', true), 'google');
    expect(outcome).toBe(SsoSignInError.REGISTRATION_CLOSED);
    expect(db.inserted).toHaveLength(0);
  });

  describe('where the site sells a website that is built before its owner sees it', () => {
    const selling = (instance: any, held = true) => { instance.pendingWorkspaces = { offerFor: vi.fn(async () => ({ enabled: true, held })), oweOnSignUp: vi.fn(async () => undefined) }; };

    it('opens no account for an unknown address that came from the sign-in page', async () => {
      const { self, db } = controller();
      Object.assign(db, { withPlatformAdmin: (work: () => unknown) => work(), find: async () => [] });
      selling(self);
      expect(await self.resolveSsoAccount(request(), new SsoIdentity('new@example.com', true), 'google')).toBe(SsoSignInError.NO_ACCOUNT);
      expect(await self.resolveSsoAccount(request(), new SsoIdentity('new@example.com', false, null, null, 'app:1'), 'facebook')).toBe(SsoSignInError.NO_ACCOUNT);
      expect(db.inserted).toHaveLength(0);
    });

    it('opens it for a sign-up that named its website, and where nothing has to be built', async () => {
      const named = controller();
      selling(named.self);
      expect((await named.self.resolveSsoAccount(request(), new SsoIdentity('new@example.com', true), 'google', 'Rowan Joinery')).id).toBe(99);
      const instant = controller();
      selling(instant.self, false);
      expect((await instant.self.resolveSsoAccount(request(), new SsoIdentity('new@example.com', true), 'google')).id).toBe(99);
    });

    it('does not let an account of another site join without a name, and still signs in its own people', async () => {
      const { self } = controller(new DatabaseStub([existing]));
      selling(self);
      vi.spyOn(self, 'joinStorefrontSite').mockResolvedValue(undefined);
      vi.spyOn(self, 'soldWorkspaceTeamAccount').mockResolvedValue(null);
      const member = vi.spyOn(self, 'belongsToStorefrontSite').mockResolvedValue(false);
      expect(await self.resolveSsoAccount(request(), new SsoIdentity('owner@example.com', true), 'google')).toBe(SsoSignInError.NO_ACCOUNT);
      member.mockResolvedValue(true);
      expect(await self.resolveSsoAccount(request(), new SsoIdentity('owner@example.com', true), 'google')).toBe(existing);
    });
  });

  it("refuses an existing account from ANOTHER site where this site's registration is closed — joining is signing up", async () => {
    const { self } = controller(new DatabaseStub([existing]));
    vi.spyOn(self, 'isFrontendRegistrationEnabledForRequest').mockResolvedValue(false);
    vi.spyOn(self, 'belongsToStorefrontSite').mockResolvedValue(false);
    const join = vi.spyOn(self, 'joinStorefrontSite').mockResolvedValue(undefined);
    const outcome = await self.resolveSsoAccount(request(), new SsoIdentity('owner@example.com', true), 'google');
    expect(outcome).toBe(SsoSignInError.REGISTRATION_CLOSED);
    expect(join).not.toHaveBeenCalled();
    expect(self.setEmailVerified).not.toHaveBeenCalled();
  });

  it("still signs in a member of this site where registration is closed", async () => {
    const { self } = controller(new DatabaseStub([existing]));
    vi.spyOn(self, 'isFrontendRegistrationEnabledForRequest').mockResolvedValue(false);
    vi.spyOn(self, 'belongsToStorefrontSite').mockResolvedValue(true);
    vi.spyOn(self, 'joinStorefrontSite').mockResolvedValue(undefined);
    expect(await self.resolveSsoAccount(request(), new SsoIdentity('owner@example.com', true), 'google')).toBe(existing);
  });

  it('lets an account from another site join where registration is open', async () => {
    const { self } = controller(new DatabaseStub([existing]));
    vi.spyOn(self, 'belongsToStorefrontSite').mockResolvedValue(false);
    const join = vi.spyOn(self, 'joinStorefrontSite').mockResolvedValue(undefined);
    expect(await self.resolveSsoAccount(request(), new SsoIdentity('owner@example.com', true), 'google')).toBe(existing);
    expect(join).toHaveBeenCalledWith(expect.anything(), 7);
  });

  it("signs in the console account of someone on the team of a workspace this site sold, creating nothing and joining nothing", async () => {
    const vera = { id: 9, email: 'vera@example.com', account_scope: 'console' };
    const { self, db } = controller();
    vi.spyOn(self, 'isFrontendRegistrationEnabledForRequest').mockResolvedValue(false);
    const team = vi.spyOn(self, 'soldWorkspaceTeamAccount').mockResolvedValue(vera);
    const join = vi.spyOn(self, 'joinStorefrontSite').mockResolvedValue(undefined);
    vi.spyOn(self, 'setEmailProven').mockResolvedValue(undefined);

    expect(await self.resolveSsoAccount(request(), new SsoIdentity('vera@example.com', true), 'google')).toBe(vera);
    expect(team).toHaveBeenCalledWith(expect.anything(), 'vera@example.com');
    expect(db.inserted).toHaveLength(0);
    expect(join).not.toHaveBeenCalled();
  });

  it('keeps a team account that is not active out', async () => {
    const { self, db } = controller();
    vi.spyOn(self, 'soldWorkspaceTeamAccount').mockResolvedValue({ id: 9, email: 'vera@example.com' });
    vi.spyOn(self, 'getUserAccountStatus').mockResolvedValue(AccountStatus.SUSPENDED);
    expect(await self.resolveSsoAccount(request(), new SsoIdentity('vera@example.com', true), 'google')).toBe(SsoSignInError.ACCOUNT_INACTIVE);
    expect(db.inserted).toHaveLength(0);
  });

  it("does not look for a team account when the site's own account exists", async () => {
    const { self } = controller(new DatabaseStub([existing]));
    const team = vi.spyOn(self, 'soldWorkspaceTeamAccount');
    vi.spyOn(self, 'belongsToStorefrontSite').mockResolvedValue(true);
    vi.spyOn(self, 'joinStorefrontSite').mockResolvedValue(undefined);
    expect(await self.resolveSsoAccount(request(), new SsoIdentity('owner@example.com', true), 'google')).toBe(existing);
    expect(team).not.toHaveBeenCalled();
  });

  it('treats a missing emailVerified in a hook answer as NOT verified', () => {
    expect(SsoIdentity.from({ email: 'a@example.com' }).emailVerified).toBe(false);
    expect(SsoIdentity.from({ email: 'a@example.com', emailVerified: true }).emailVerified).toBe(true);
  });
});

describe('a visitor who presses Cancel at the provider', () => {
  it.each(['access_denied', 'user_cancelled_authorize'])('is back on the page they left with nothing reported (%s)', async (error) => {
    const { instance } = controller();
    const { state, cookie } = await startedCookie();
    const res = response();
    await instance.ssoCallback(request({ error, state: state.state }, { [CookieConstants.SSO_STATE]: cookie }) as any, res as any);
    expect(redirectedTo(res).pathname + redirectedTo(res).search).toBe('/login');
  });
});

describe('the redirect round trip', () => {
  it('start sends the browser to the provider with state + PKCE and seals them in a cookie scoped to the callback', async () => {
    const { instance } = controller();
    const client = fakeClient(new SsoIdentity('x@example.com', true));
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(client as any);
    const res = response();
    await instance.ssoStart(request({ returnTo: '/checkout', errorTo: '/login' }) as any, res as any);

    const [redirectUri, state, challenge] = client.authorizationUrl.mock.calls[0] as any[];
    expect(redirectUri).toBe('https://shop.example/api/auth/sso/google/callback');
    expect(state).toBeTruthy();
    expect(challenge).toBeTruthy();
    const [name, value, options] = res.cookie.mock.calls[0];
    expect(name).toBe(CookieConstants.SSO_STATE);
    expect(options).toMatchObject({ httpOnly: true, path: '/api/auth/sso/google/callback' });
    expect(SsoOauthState.parse(value)?.state.returnTo).toBe('/checkout');
    expect(res.redirect).toHaveBeenCalledWith(302, 'https://provider.example/authorize?x=1');
  });

  it('start refuses an unknown or unconfigured provider back to the page it came from', async () => {
    const { instance } = controller();
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(null);
    const res = response();
    await instance.ssoStart(request({ errorTo: '/login?next=%2Fcart' }) as any, res as any);
    const target = redirectedTo(res);
    expect(target.pathname).toBe('/login');
    expect(target.searchParams.get('next')).toBe('/cart');
    expect(target.searchParams.get('ssoError')).toBe('not_enabled');
  });

  it('never redirects off-site, whatever returnTo and errorTo say', async () => {
    const { instance } = controller();
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(fakeClient(new SsoIdentity('x@example.com', true)) as any);
    const res = response();
    await instance.ssoStart(request({ returnTo: '//evil.example/steal', errorTo: 'https://evil.example' }) as any, res as any);
    const parsed = SsoOauthState.parse(res.cookie.mock.calls[0][1]);
    expect(parsed?.state.returnTo).toBe('/account');
    expect(parsed?.state.errorTo).toBe('/login');
  });

  it('a callback whose state does not match the cookie is refused', async () => {
    const { instance } = controller();
    const { cookie } = await startedCookie();
    const res = response();
    await instance.ssoCallback(request({ state: 'forged', code: 'c' }, { [CookieConstants.SSO_STATE]: cookie }) as any, res as any);
    expect(redirectedTo(res).searchParams.get('ssoError')).toBe('invalid_state');
  });

  it('a state started for one provider cannot complete on another', async () => {
    const { instance } = controller();
    const { state, cookie } = await startedCookie('github');
    const res = response();
    await instance.ssoCallback(request({ state: state.state, code: 'c' }, { [CookieConstants.SSO_STATE]: cookie }, 'google') as any, res as any);
    expect(redirectedTo(res).searchParams.get('ssoError')).toBe('invalid_state');
  });

  it('an account with two-step verification is sent back to sign in with its password', async () => {
    const { instance, self } = controller(new DatabaseStub([{ id: 7, email: 'owner@example.com' }]));
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(fakeClient(new SsoIdentity('owner@example.com', true)) as any);
    vi.spyOn(self, 'isTwoFactorEnabled').mockResolvedValue(true);
    const completed = vi.spyOn(self, 'completeSsoSignIn');
    const { state, cookie } = await startedCookie();
    const res = response();
    await instance.ssoCallback(request({ state: state.state, code: 'c' }, { [CookieConstants.SSO_STATE]: cookie }) as any, res as any);
    expect(redirectedTo(res).searchParams.get('ssoError')).toBe('two_factor_required');
    expect(completed).not.toHaveBeenCalled();
  });

  it('an unverified address is refused and no session is issued', async () => {
    const { instance, self } = controller(new DatabaseStub([{ id: 7, email: 'owner@example.com' }]));
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(fakeClient(new SsoIdentity('owner@example.com', false)) as any);
    const completed = vi.spyOn(self, 'completeSsoSignIn');
    const { state, cookie } = await startedCookie();
    const res = response();
    await instance.ssoCallback(request({ state: state.state, code: 'c' }, { [CookieConstants.SSO_STATE]: cookie }) as any, res as any);
    expect(redirectedTo(res).searchParams.get('ssoError')).toBe('unverified_email');
    expect(completed).not.toHaveBeenCalled();
  });

  it('a verified sign-in issues the session, leaves the user handoff and returns to where it started', async () => {
    const { instance, self } = controller(new DatabaseStub([{ id: 7, email: 'owner@example.com' }]));
    const client = fakeClient(new SsoIdentity('owner@example.com', true));
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(client as any);
    vi.spyOn(self, 'completeSsoSignIn').mockResolvedValue({ token: 't', user: { id: '7', email: 'owner@example.com', roles: ['customer'], permissions: ['x'] } });
    const { state, cookie } = await startedCookie('google', '/checkout');
    const res = response();
    await instance.ssoCallback(request({ state: state.state, code: 'the-code' }, { [CookieConstants.SSO_STATE]: cookie }) as any, res as any);

    expect(client.identify).toHaveBeenCalledWith('the-code', 'https://shop.example/api/auth/sso/google/callback', state.verifier, {}, state.nonce);
    const handoff = res.cookie.mock.calls.find((call: any[]) => call[0] === CookieConstants.SSO_HANDOFF);
    expect(handoff?.[2]).toMatchObject({ httpOnly: false, domain: undefined });
    expect(JSON.parse(Buffer.from(handoff?.[1], 'base64url').toString('utf8'))).toEqual({ id: '7', email: 'owner@example.com', roles: ['customer'] });
    expect(res.redirect).toHaveBeenCalledWith(302, '/checkout');
  });
});

describe('a provider that gives no address', () => {
  /** A database that keeps the settings rows, so a code and its wrong tries are really stored. */
  class Rows extends DatabaseStub {
    readonly rows = new Map<string, string>();
    withPlatformAdmin(run: () => unknown) { return run(); }
    async find(_table: string, options: any) { const value = this.rows.get(options.where.key); return value === undefined ? [] : [{ key: options.where.key, value }]; }
    async insert(table: string, row: any) { if (row.key) this.rows.set(row.key, row.value); return super.insert(table, row); }
    async update(_table: string, where: any, data: any) {
      if (!this.rows.has(where.key) || (where.value !== undefined && this.rows.get(where.key) !== where.value)) return null;
      this.rows.set(where.key, data.value);
      return data;
    }
    async delete(_table: string, where: any) { return this.rows.delete(where.key); }
  }

  const arrived = async (users: any[] = []) => {
    const { instance, self } = controller(new Rows(users) as any);
    self.auth = { ...grants, hashPassword: async (value: string) => `h:${value}`, comparePassword: async (value: string, hash: string) => hash === `h:${value}` };
    const throttle = new Map<string, any>();
    vi.spyOn(self, 'readLoginThrottleState').mockImplementation(async (key: any) => throttle.get(key) ?? { count: 0 });
    vi.spyOn(self, 'upsertMeta').mockImplementation(async (key: any, value: any) => { throttle.set(key, value.startsWith('{') ? JSON.parse(value) : value); });
    vi.spyOn(self, 'clearLoginThrottleState').mockImplementation(async (key: any) => { throttle.delete(key); });
    for (const name of ['setEmailProven', 'joinStorefrontSite']) vi.spyOn(self, name).mockResolvedValue(undefined);
    vi.spyOn(self, 'belongsToStorefrontSite').mockResolvedValue(true);
    vi.spyOn(self, 'provenTeamAccount').mockResolvedValue(null);
    vi.spyOn(self, 'afterSignIn').mockImplementation(async (_user: any, to: any) => to);
    const sent: string[] = [];
    vi.spyOn(self, 'sendSignInCodeEmail').mockImplementation(async (mail: any) => { sent.push(mail.code); return true; });
    const signedIn = vi.spyOn(self, 'completeSsoSignIn').mockResolvedValue({ token: 't', user: { id: '7' } });
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(fakeClient(new SsoIdentity('', false, 'Ana', null, 'app:42')) as any);
    const { state, cookie } = await startedCookie('google', '/checkout');
    const res = response();
    await instance.ssoCallback(request({ state: state.state, code: 'c' }, { [CookieConstants.SSO_STATE]: cookie }) as any, res as any);
    const ticket = (res.cookie.mock.calls.find((call: any[]) => call[0] === CookieConstants.SSO_EMAIL) as any[])?.[1];
    const post = async (body: any, as = ticket) => {
      const answer = response();
      await instance.ssoEmail({ ...request({}, { [CookieConstants.SSO_EMAIL]: as }), body } as any, answer as any);
      return answer.json.mock.calls[0][0];
    };
    return { res, ticket, post, sent, signedIn, throttle };
  };
  const wrong = (code: string) => (code === '000000' ? '111111' : '000000');

  it('asks for one, and the code sent there signs in to the account that already has the address', async () => {
    const { res, post, sent, signedIn, throttle } = await arrived([{ id: 7, email: 'ana@example.com' }]);
    expect(res.redirect).toHaveBeenCalledWith(302, '/your-email/google?next=%2Fcheckout');
    expect(await post({ email: 'Ana@Example.com' })).toEqual({ sent: true });
    expect(signedIn).not.toHaveBeenCalled();
    expect(await post({ code: sent[0], next: '/checkout' })).toEqual({ next: '/checkout' });
    expect((signedIn.mock.calls[0] as any[])[2]).toMatchObject({ id: 7 });
    expect([...throttle.entries()].filter(([key, value]) => key.startsWith('sso:google:') && value === '7')).toHaveLength(1);
    expect((await post({ code: sent[0] })).code).toBe('codeExpired');
  });

  it('never leaves the site for the page to go on to', async () => {
    const { post, sent } = await arrived([{ id: 7, email: 'ana@example.com' }]);
    await post({ email: 'ana@example.com' });
    expect(await post({ code: sent[0], next: 'https://evil.example' })).toEqual({ next: '/account' });
  });

  it('stops a code after five wrong tries, even for the right digits', async () => {
    const { post, sent, signedIn } = await arrived();
    await post({ email: 'ana@example.com' });
    for (let tries = 0; tries < 5; tries += 1) expect((await post({ code: wrong(sent[0]) })).code).toBe('codeInvalid');
    expect((await post({ code: sent[0] })).code).toBe('codeExpired');
    expect(signedIn).not.toHaveBeenCalled();
  });

  it('counts wrong tries that arrive together', async () => {
    const { post, sent } = await arrived();
    await post({ email: 'ana@example.com' });
    await Promise.all(Array.from({ length: 20 }, () => post({ code: wrong(sent[0]) })));
    let more = 0;
    while ((await post({ code: wrong(sent[0]) })).code === 'codeInvalid') more += 1;
    expect(more).toBeLessThan(5);
  });

  it('sends the code only so many times, and a code sent before the last one does not work', async () => {
    const { post, sent } = await arrived();
    await post({ email: 'ana@example.com' });
    await post({ email: 'anna@example.com' });
    if (sent[0] !== sent[1]) expect((await post({ code: sent[0] })).code).toBe('codeInvalid');
    const answers = [];
    for (let tries = 0; tries < 6; tries += 1) answers.push((await post({ email: 'ana@example.com' })).code);
    expect(answers).toContain('tooManyAttempts');
    expect(sent.length).toBeLessThanOrEqual(5);
  });

  it('refuses a ticket with somebody else written in it, or none at all', async () => {
    const { ticket, post, sent } = await arrived();
    const forged = { ...JSON.parse(Buffer.from(ticket, 'base64url').toString('utf8')), i: 'app:7' };
    for (const as of [Buffer.from(JSON.stringify(forged)).toString('base64url'), '']) {
      expect(await post({ email: 'ana@example.com' }, as)).toEqual({ error: 'invalid_state' });
    }
    expect(sent).toHaveLength(0);
  });
});

describe('the redirect URI', () => {
  it('the callback exchanges the code with the address start sent, even if the site address now resolves differently', async () => {
    const { instance, self } = controller(new DatabaseStub([{ id: 7, email: 'owner@example.com' }]));
    const client = fakeClient(new SsoIdentity('owner@example.com', true));
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(client as any);
    vi.spyOn(self, 'completeSsoSignIn').mockResolvedValue({ token: 't', user: { id: '7' } });
    const { state, cookie } = await startedCookie();
    // Arriving from the provider, the request carries no storefront referer to work the address out from.
    vi.spyOn(self, 'getFrontendBaseUrl').mockResolvedValue('http://internal-api:3000');
    await instance.ssoCallback(request({ state: state.state, code: 'c' }, { [CookieConstants.SSO_STATE]: cookie }) as any, response() as any);
    expect(client.identify).toHaveBeenCalledWith('c', 'https://shop.example/api/auth/sso/google/callback', state.verifier, {}, state.nonce);
  });
});

describe("Apple's form POST answer", () => {
  it('reads state, code and the first-time name from the posted form and signs in', async () => {
    const { instance, self } = controller(new DatabaseStub([{ id: 7, email: 'owner@example.com' }]));
    const client = fakeClient(new SsoIdentity('owner@example.com', true));
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(client as any);
    vi.spyOn(self, 'completeSsoSignIn').mockResolvedValue({ token: 't', user: { id: '7' } });
    const { state, cookie } = await startedCookie('apple', '/account');
    const res = response();
    const posted = {
      ...request({}, { [CookieConstants.SSO_STATE]: cookie }, 'apple'),
      method: 'POST',
      body: { state: state.state, code: 'apple-code', user: JSON.stringify({ name: { firstName: 'Мария', lastName: 'Петрова' }, email: 'owner@example.com' }) },
    };
    await instance.ssoCallback(posted as any, res as any);
    expect(client.identify).toHaveBeenCalledWith('apple-code', 'https://shop.example/api/auth/sso/apple/callback', state.verifier, { firstName: 'Мария', lastName: 'Петрова' }, state.nonce);
    expect(res.redirect).toHaveBeenCalledWith(302, '/account');
  });

  it('refuses an Apple answer that arrives as a link instead of a POST', async () => {
    const { instance } = controller();
    const identify = vi.fn();
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue({ ...fakeClient(new SsoIdentity('x@example.com', true)), identify } as any);
    const { state, cookie } = await startedCookie('apple');
    const res = response();
    await instance.ssoCallback({ ...request({ state: state.state, code: 'c' }, { [CookieConstants.SSO_STATE]: cookie }, 'apple'), method: 'GET' } as any, res as any);
    expect(identify).not.toHaveBeenCalled();
    expect(redirectedTo(res).searchParams.get('ssoError')).toBe(SsoSignInError.INVALID_STATE.value);
  });

  it("start seals Apple's state in a cookie its cross-site POST brings back", async () => {
    const { instance } = controller();
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(fakeClient(new SsoIdentity('x@example.com', true)) as any);
    const res = response();
    await instance.ssoStart({ ...request({ returnTo: '/account' }, {}, 'apple'), path: '/api/auth/sso/apple/start' } as any, res as any);
    const stateCookie = res.cookie.mock.calls.find((call: any[]) => call[0] === CookieConstants.SSO_STATE);
    expect(stateCookie?.[2]).toMatchObject({ sameSite: 'none', secure: true, path: '/api/auth/sso/apple/callback' });
  });
});

describe('SsoOauthState.localPath', () => {
  it.each([
    ['/account', '/account'],
    ['/login?next=%2Fcart', '/login?next=%2Fcart'],
    ['//evil.example', ''],
    ['/\\evil.example', ''],
    ['https://evil.example/', ''],
    ['account', ''],
    ['', ''],
  ])('%s → %s', (input, expected) => {
    expect(SsoOauthState.localPath(input)).toBe(expected);
  });
});

describe('a provider that returns to the api host', () => {
  const apiHost = () => vi.spyOn(SiteBaseUrl, 'apiHostUrl')
    .mockImplementation(async (_tenant: string, path = '') => (path ? `https://api.shop.example${path.replace(/^\/api/, '')}` : 'https://api.shop.example'));

  it('is told the api address when its settings ask for it', async () => {
    const { instance } = controller();
    apiHost();
    const client = { ...fakeClient(new SsoIdentity('x@example.com', true)), returnsOnApiHost: true };
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(client as any);
    const res = response();
    await instance.ssoStart(request() as any, res as any);
    expect((client.authorizationUrl.mock.calls[0] as any[])[0]).toBe('https://api.shop.example/auth/sso/google/callback');
    expect(res.cookie.mock.calls[0][2]).toMatchObject({ path: '/api/auth/sso/google/callback' });
  });

  it('is passed on from the api host to the website with the same answer, method kept', async () => {
    const { instance } = controller();
    apiHost();
    const res = response();
    const arrived = { ...request(), headers: { host: 'api.shop.example' }, get: () => 'api.shop.example', originalUrl: '/api/auth/sso/google/callback?code=c&state=s' };
    await instance.ssoCallback(arrived as any, res as any);
    expect(res.redirect).toHaveBeenCalledWith(307, 'https://shop.example/api/auth/sso/google/callback?code=c&state=s');
    expect(res.clearCookie).not.toHaveBeenCalled();
  });

  it('is handled in place once it is on the website', async () => {
    const { instance } = controller();
    apiHost();
    const res = response();
    await instance.ssoCallback(request({ code: 'c', state: 's' }) as any, res as any);
    expect(res.redirect.mock.calls[0][0]).toBe(302);
  });
});

describe('a provider sign-up on a site whose sign-up makes a workspace', () => {
  const owed = (enabled = true) => {
    const store = { get: vi.fn(), put: vi.fn(async () => undefined), remove: vi.fn(), swap: vi.fn() };
    const real = new PendingSignupWorkspace({ offerFor: vi.fn(async () => ({ enabled })) } as any, store as any, { hooks: { emit: vi.fn() }, writeLog: vi.fn() } as any);
    return Object.assign(real, { remember: vi.spyOn(real, 'remember'), settle: vi.fn(async () => null) });
  };

  it('start seals the business name with the rest of the state, so it cannot be changed on the way back', async () => {
    const { instance } = controller();
    vi.spyOn(SsoOauthClientFactory.prototype, 'forProvider').mockResolvedValue(fakeClient(new SsoIdentity('x@example.com', true)) as any);
    const res = response();
    await instance.ssoStart(request({ workspaceName: '  Studio Mila  ' }) as any, res as any);
    const parsed = SsoOauthState.parse(res.cookie.mock.calls[0][1]);
    expect(parsed?.state.workspaceName).toBe('Studio Mila');
    const edited = new SsoOauthState(parsed!.state.state, parsed!.state.verifier, parsed!.state.returnTo, parsed!.state.errorTo, parsed!.state.redirectUri, 'Someone else');
    expect(edited.scope('google', null)).not.toBe(parsed!.state.scope('google', null));
  });

  it('a new account owes the workspace under the name typed at sign-up', async () => {
    const { self } = controller();
    const pending = owed();
    self.pendingWorkspaces = pending;
    const outcome = await self.resolveSsoAccount(request(), new SsoIdentity('new@example.com', true, 'Ana'), 'google', 'Studio Mila');
    expect(pending.remember).toHaveBeenCalledWith(outcome.id, expect.anything(), 'Studio Mila');
  });

  it('an existing account signing in with the provider is never given a second workspace', async () => {
    const { self } = controller(new DatabaseStub([{ id: 7, email: 'owner@example.com' }]));
    vi.spyOn(self, 'belongsToStorefrontSite').mockResolvedValue(true);
    vi.spyOn(self, 'joinStorefrontSite').mockResolvedValue(undefined);
    const pending = owed();
    self.pendingWorkspaces = pending;
    await self.resolveSsoAccount(request(), new SsoIdentity('owner@example.com', true), 'google', 'Studio Mila');
    expect(pending.remember).not.toHaveBeenCalled();
  });

  it('a site that sells no workspace owes none', async () => {
    const { self } = controller();
    const pending = owed(false);
    self.pendingWorkspaces = pending;
    await self.resolveSsoAccount(request(), new SsoIdentity('new@example.com', true), 'google', 'Studio Mila');
    expect(pending.remember).not.toHaveBeenCalled();
  });

  it('the owed workspace is created before the session, as a password sign-in creates it', async () => {
    const { self } = controller();
    const order: string[] = [];
    const pending = owed();
    pending.settle.mockImplementation(async () => { order.push('settle'); return null; });
    self.pendingWorkspaces = pending;
    vi.spyOn(self, 'issueLoginSession').mockImplementation(async () => { order.push('session'); return { token: 't', user: { id: 99 } }; });
    vi.spyOn(self, 'clearLoginThrottleState').mockResolvedValue(undefined);
    await self.completeSsoSignIn(request(), response(), { id: 99, email: 'new@example.com' }, 'google');
    expect(pending.settle).toHaveBeenCalledWith('99', 'new@example.com', expect.anything());
    expect(order).toEqual(['settle', 'session']);
  });
});
