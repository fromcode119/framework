import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkOnlyAccount, PluginSignInLink, SystemConstants } from '@fromcode119/core';
import { AuthControllerAccount } from '@api/controllers/auth/auth-controller-account';
import { AuthControllerSignInLink } from '@api/controllers/auth/auth-controller-sign-in-link';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';

/** What an emailed sign-in link may open: only an account whose owner has not chosen a password yet. */
const READER = { id: 7, email: 'reader@site.test', password: 'random-hash' };
const BOOK = '/books/free/read?x=1';

let rows: Map<string, { key: string; value: string; tenant_id: string | null }>;
let user: { id: number; email: string; password: string };
let session: ReturnType<typeof vi.fn>;

const db = {
  find: async (_table: string, query: any) => [...rows.values()].filter((row) => row.key === query.where.key),
  findOne: async (table: string, where: any) => (table === SystemConstants.TABLE.USERS ? (where.id === user.id ? user : null) : rows.get(where.key) ?? null),
  insert: async (_table: string, row: any) => { rows.set(row.key, { tenant_id: null, ...row }); return row; },
  update: async (_table: string, _where: any, patch: any) => { Object.assign(user, patch); return user; },
  withPlatformAdmin: async (fn: () => Promise<unknown>) => fn(),
};

const controller = (type: any) => Object.assign(Object.create(type.prototype), {
  db, manager: { writeLog: async () => undefined }, issueLoginSession: session, writePageHandoff: () => undefined, joinStorefrontSite: async () => undefined,
  readMetaRow: async (key: string) => rows.get(key) ?? null, getUserAccountStatus: async () => AccountStatus.ACTIVE, isTwoFactorEnabled: async () => false, setEmailVerified: async () => undefined,
  auth: { comparePassword: async (typed: string, stored: string) => `hash:${typed}` === stored, hashPassword: async (typed: string) => `hash:${typed}` },
  validatePasswordAgainstPolicy: async () => null, pushPasswordHistory: async () => undefined, upsertMeta: async () => undefined, setForcePasswordReset: async () => undefined,
  revokeOtherSessionsForUser: async () => undefined, forgetCircleLink: () => undefined, sendSecurityNotification: async () => undefined,
});

const open = async (expiresAt: string | null, signedInAs?: number): Promise<string> => {
  rows.set(PluginSignInLink.tokenKey(PluginSignInLink.hash('t')), { key: '', tenant_id: null, value: JSON.stringify({ userId: 7, email: READER.email, tenantId: null, next: BOOK, expiresAt }) });
  let to = '';
  await controller(AuthControllerSignInLink).signInWithLink({ query: { token: 't' }, headers: {}, user: signedInAs ? { id: signedInAs } : undefined }, { redirect: (_status: number, url: string) => { to = url; } });
  return to;
};

const change = async (body: Record<string, unknown>): Promise<number> => {
  let status = 200;
  const res: any = { status: (code: number) => { status = code; return res; }, json: () => res };
  await controller(AuthControllerAccount).changePassword({ user: { id: 7, jti: 'mine' }, body, headers: {} }, res);
  return status;
};

const PAST = new Date(Date.now() - 1000).toISOString();

beforeEach(async () => {
  rows = new Map();
  user = { ...READER };
  session = vi.fn(async () => ({}));
  await LinkOnlyAccount.mark(db, 7, READER.password);
});

describe('an emailed sign-in link', () => {
  it('signs in an account that has no password yet', async () => {
    expect(await open(null)).toBe(BOOK);
    expect(session).toHaveBeenCalledTimes(1);
  });

  it('signs nobody in once a password is chosen, however it was set, and keeps the page for after the sign-in', async () => {
    user.password = 'hash:set-by-anyone';
    for (const expiry of [null, PAST]) expect(await open(expiry)).toBe(`/login?signInLinkError=password&next=${encodeURIComponent(BOOK)}`);
    expect(await open(null, 99)).toContain('signInLinkError=password');
    expect(session).not.toHaveBeenCalled();
  });

  it('takes the account owner who is already signed in straight to the page', async () => {
    user.password = 'hash:mine';
    expect(await open(null, 7)).toBe(BOOK);
    expect(session).not.toHaveBeenCalled();
  });

  it('signs nobody in when the account has no mark, or a mark a site wrote', async () => {
    rows.clear();
    expect(await open(null)).toContain('signInLinkError=password');
    await LinkOnlyAccount.mark(db, 7, READER.password);
    rows.get(LinkOnlyAccount.key(7))!.tenant_id = 'some-site';
    expect(await open(null)).toContain('signInLinkError=password');
    expect(session).not.toHaveBeenCalled();
  });

  it('stops at its expiry', async () => {
    expect(await open(PAST)).toContain('signInLinkError=expired');
    expect(session).not.toHaveBeenCalled();
  });
});

describe('the first password', () => {
  it('needs no current one, and the next change does', async () => {
    expect(await change({ newPassword: 'first' })).toBe(200);
    expect(user.password).toBe('hash:first');
    expect(await change({ newPassword: 'second' })).toBe(400);
    expect(await change({ newPassword: 'second', currentPassword: 'wrong' })).toBe(400);
    expect(user.password).toBe('hash:first');
    expect(await open(null)).toContain('signInLinkError=password');
  });
});
