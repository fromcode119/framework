import { afterEach, describe, expect, it, vi } from 'vitest';
import { SystemConstants } from '@fromcode119/core';
import { AuthControllerSsoOauth } from '@api/controllers/auth/auth-controller-sso-oauth';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';
import { SsoAccountLink } from '@api/controllers/auth/sso/sso-account-link';
import { SsoIdentity } from '@api/controllers/auth/sso/sso-identity';
import { SsoSignInError } from '@api/controllers/auth/sso/enums/sso-sign-in-error.enum';

/**
 * Sign-in through a provider that does not vouch for addresses (Facebook). Only the emailed link may join the
 * provider's profile to an account: the address on such a profile can be anybody's.
 */
class Store {
  meta: any[] = [];
  constructor(readonly users: any[] = []) {}
  private rows(table: string) { return table === SystemConstants.TABLE.USERS ? this.users : this.meta; }
  private match(row: any, where: any) { return Object.entries(where || {}).every(([key, value]) => String(row[key]) === String(value)); }
  async withPlatformAdmin(work: any) { return work(); }
  async findOne(table: string, where: any) { return this.rows(table).find((row) => this.match(row, where)) ?? null; }
  async find(table: string, options: any) { return this.rows(table).filter((row) => this.match(row, options?.where)); }
  async insert(table: string, row: any) { const made = { id: 90 + this.users.length, ...row }; this.rows(table).push(made); return made; }
  async update(table: string, where: any, values: any) { this.rows(table).filter((row) => this.match(row, where)).forEach((row) => Object.assign(row, values)); }
  async delete(table: string, where: any) { if (table !== SystemConstants.TABLE.USERS) this.meta = this.meta.filter((row) => !this.match(row, where)); }
}

const identity = new SsoIdentity('ana@example.com', false, 'Ana', 'Petrova', 'app:42');
const request: any = { headers: {}, query: {}, get: () => undefined, ip: '127.0.0.1', socket: {} };

const build = (users: any[] = []) => {
  const db = new Store(users);
  const manager: any = { db, hooks: { call: vi.fn(), emit: vi.fn(), on: vi.fn() }, writeLog: vi.fn(async () => undefined) };
  const self = new AuthControllerSsoOauth(manager, { hashPassword: vi.fn(async () => 'hashed') } as any) as any;
  vi.spyOn(self, 'isFrontendAuthEnabledForRequest').mockResolvedValue(true);
  vi.spyOn(self, 'isFrontendRegistrationEnabledForRequest').mockResolvedValue(true);
  vi.spyOn(self, 'getUserAccountStatus').mockResolvedValue(AccountStatus.ACTIVE);
  vi.spyOn(self, 'joinStorefrontSite').mockResolvedValue(undefined);
  const tokens: string[] = [];
  vi.spyOn(self, 'buildEmailVerificationUrl').mockImplementation(async (_req: any, token: any) => { tokens.push(token); return 'https://shop.example/verify'; });
  const send = vi.spyOn(self, 'sendVerificationEmail').mockResolvedValue(true);
  return { self, db, tokens, send, signIn: () => self.resolveSsoAccount(request, identity, 'facebook') };
};

afterEach(() => vi.restoreAllMocks());

describe('an account behind a provider that does not vouch for addresses', () => {
  it('opens the account, and signs it in only after the emailed link is opened', async () => {
    const { self, db, tokens, signIn } = build();
    expect(await signIn()).toBe(SsoSignInError.CONFIRM_EMAIL);
    expect(db.users).toHaveLength(1);
    expect(await signIn()).toBe(SsoSignInError.CONFIRM_EMAIL);
    expect(db.users).toHaveLength(1);

    expect((await self.consumeEmailVerificationToken(tokens[tokens.length - 1])).ok).toBe(true);
    expect((await signIn()).email).toBe('ana@example.com');
  });

  it('never joins an account that already has the address', async () => {
    const { signIn, send } = build([{ id: 7, email: 'ana@example.com', roles: ['customer'] }]);
    expect(await signIn()).toBe(SsoSignInError.ACCOUNT_EXISTS);
    expect(send).not.toHaveBeenCalled();
  });

  it('drops the waiting profile when the owner of the address proves it another way', async () => {
    const { self, db, tokens, signIn } = build();
    await signIn();
    await self.resolveSsoAccount(request, new SsoIdentity('ana@example.com', true), 'google');
    await self.consumeEmailVerificationToken(tokens[0]);
    expect(await signIn()).toBe(SsoSignInError.ACCOUNT_EXISTS);
    expect(await SsoAccountLink.of('facebook', 'app:42').userId(db)).toBe(0);
  });

  it('ignores a link written in a site instead of the platform', async () => {
    const { db, signIn } = build([{ id: 7, email: 'owner@example.com', roles: ['admin'] }]);
    db.meta.push({ key: SsoAccountLink.of('facebook', 'app:42').key, value: '7', tenant_id: 'site-1' });
    expect(await signIn()).toBe(SsoSignInError.CONFIRM_EMAIL);
  });

  it('says so when there is no address, or the email could not be sent', async () => {
    const { self, send, signIn } = build();
    expect(await self.resolveSsoAccount(request, new SsoIdentity('', false, null, null, 'app:42'), 'facebook')).toBe(SsoSignInError.NO_EMAIL);
    send.mockResolvedValue(false);
    expect(await signIn()).toBe(SsoSignInError.EMAIL_NOT_SENT);
  });
});
