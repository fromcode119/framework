import { describe, expect, it, vi } from 'vitest';
import jwt from 'jsonwebtoken';
import { AuthManager } from '@fromcode119/auth';
import { SystemConstants } from '@fromcode119/core';
import { AuthController } from '@api/controllers/auth';
import { ServerAuthSetup } from '@api/server/server-auth-setup';

/**
 * An app's sign-in lasts while the app is used, and still ends when someone ends it. Through the real issuer,
 * the real token check and the real renewal, over one in-memory table of sessions.
 */
const MINUTE = 60_000;

const setup = (settings: Record<string, string> = {}) => {
  const tables: Record<string, any[]> = {
    [SystemConstants.TABLE.USERS]: [{ id: 7, email: 'a@x.test', roles: ['customer'] }],
    [SystemConstants.TABLE.SESSIONS]: [],
    [SystemConstants.TABLE.META]: Object.entries(settings).map(([key, value]) => ({ key, value })),
  };
  const matching = (table: any, where: any = {}) => (tables[table] ?? []).filter((row) => Object.entries(where).every(([key, value]) => row[key] === value));
  const db: any = {
    eq: (_column: unknown, value: unknown) => ({ tokenId: value }),
    find: async (table: any, options: any = {}) => matching(typeof table === 'string' ? table : SystemConstants.TABLE.SESSIONS, options.where),
    findOne: async (table: string, where: any) => matching(table, where)[0] ?? null,
    insert: async (table: string, row: any) => { (tables[table] ??= []).push({ isRevoked: false, ...row }); return row; },
    update: async (table: string, where: any, patch: any) => { const rows = matching(table, where); rows.forEach((row) => Object.assign(row, patch)); return rows[0] ?? null; },
    withPlatformAdmin: (run: () => unknown) => run(),
    withTenant: (_id: string, run: () => unknown) => run(),
  };
  const auth = new AuthManager('test-secret-123');
  new ServerAuthSetup(auth, db, { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as any).configure();
  const controller: any = new AuthController({ db, hooks: { on: vi.fn(), emit: vi.fn(), call: vi.fn() }, writeLog: vi.fn(async () => undefined) } as any, auth);
  const request = (client: string, user?: any): any => {
    const headers: Record<string, string> = { host: 'shop.example', 'x-framework-client': client };
    return { headers, get: (name: string) => headers[name.toLowerCase()], path: '/auth/login', user, ip: '10.0.0.1', socket: {} };
  };
  const response = () => {
    const res: any = { statusCode: 200, cookie: vi.fn(), clearCookie: vi.fn() };
    res.status = (code: number) => { res.statusCode = code; return res; };
    res.json = (body: unknown) => { res.body = body; return res; };
    return res;
  };
  return {
    tables,
    auth,
    signIn: async (client: string) => (await controller.issueLoginSession(request(client), response(), tables[SystemConstants.TABLE.USERS][0])).token as string,
    renew: async (token: string) => { const res = response(); await controller.renewAppSession(request('app', await auth.verifyToken(token)), res); return res; },
    signOut: async (token: string) => controller.logout(request('app', await auth.verifyToken(token)), response()),
  };
};
const life = (token: string) => { const { iat, exp } = jwt.decode(token) as { iat: number; exp: number }; return (exp - iat) / 60; };

describe('an app renewing its sign-in', () => {
  it('goes on past the time the sign-in was first given', async () => {
    vi.useFakeTimers({ now: new Date('2026-01-01T00:00:00Z') });
    try {
      const app = setup({ [SystemConstants.META_KEY.AUTH_SESSION_DURATION]: '60' });
      const first = await app.signIn('app');
      vi.advanceTimersByTime(40 * MINUTE);
      const second = (await app.renew(first)).body.token;
      vi.advanceTimersByTime(40 * MINUTE);
      await expect(app.auth.verifyToken(first)).rejects.toThrow(/expired/);
      await expect(app.auth.verifyToken(second)).resolves.toMatchObject({ id: '7' });
      vi.advanceTimersByTime(61 * MINUTE);
      await expect(app.auth.verifyToken(second)).rejects.toThrow(/expired/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('signing out ends the renewed sign-in and the one before it', async () => {
    const app = setup();
    const first = await app.signIn('app');
    const second = (await app.renew(first)).body.token;
    await app.signOut(second);
    await expect(app.auth.verifyToken(first)).rejects.toThrow(/revoked/);
    await expect(app.auth.verifyToken(second)).rejects.toThrow(/revoked/);
  });

  it('a session ended while its renewal was on the way stays ended', async () => {
    const app = setup();
    const token = await app.signIn('app');
    const verify = app.auth.verifyToken.bind(app.auth);
    vi.spyOn(app.auth, 'verifyToken').mockImplementationOnce(async (value) => {
      const user = await verify(value);
      app.tables[SystemConstants.TABLE.SESSIONS][0].isRevoked = true;
      return user;
    });
    expect((await app.renew(token)).statusCode).toBe(401);
  });

  it('a website sign-in is never renewed, and keeps its own length', async () => {
    const app = setup({ [SystemConstants.META_KEY.AUTH_SESSION_DURATION]: '60', [SystemConstants.META_KEY.APP_SESSION_DURATION]: '525600' });
    const website = await app.signIn('frontend-ui');
    expect(life(website)).toBe(60);
    expect((await app.renew(website)).statusCode).toBe(409);
    expect(life(await app.signIn('app'))).toBe(525600);
  });

  it('carries nothing of the console, whoever signs in, at the start and renewed', async () => {
    const app = setup();
    app.tables[SystemConstants.TABLE.USERS][0].roles = ['admin', 'customer'];
    const token = await app.signIn('app');
    const visitor = { roles: ['customer'], permissions: [], platformAdmin: false, siteAdmin: false };
    expect(jwt.decode(token)).toMatchObject(visitor);
    expect(jwt.decode((await app.renew(token)).body.token)).toMatchObject(visitor);
    expect(jwt.decode(await app.signIn('admin-ui'))).toMatchObject({ roles: ['admin', 'customer'] });
  });

  it('is not renewed once the account must choose a new password', async () => {
    const app = setup();
    const token = await app.signIn('app');
    app.tables[SystemConstants.TABLE.META].push({ key: 'user:7:force_password_reset', value: 'true' });
    expect((await app.renew(token)).statusCode).toBe(403);
  });

  it('says the address the account has now', async () => {
    const app = setup();
    const token = await app.signIn('app');
    app.tables[SystemConstants.TABLE.USERS][0].email = 'new@x.test';
    expect(jwt.decode((await app.renew(token)).body.token)).toMatchObject({ email: 'new@x.test' });
  });

  it('drops a role the account has lost since, and adds none', async () => {
    const app = setup();
    app.tables[SystemConstants.TABLE.USERS][0].roles = ['customer', 'editor'];
    const token = await app.signIn('app');
    app.tables[SystemConstants.TABLE.USERS][0].roles = ['customer', 'admin'];
    expect((jwt.decode((await app.renew(token)).body.token) as { roles: string[] }).roles).toEqual(['customer']);
  });
});
