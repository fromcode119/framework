import { describe, expect, it, vi } from 'vitest';
import { AuthManager } from '@auth/auth-manager';
import { SessionCheckUnavailableError } from '@auth/session-check-unavailable-error';

/** A database that did not answer once signed the operator out: the session's cookie was cleared as if it had expired. */
describe('a session that could not be checked', () => {
  const answer = async (validator: () => Promise<boolean>) => {
    const auth = new AuthManager('a-test-secret-long-enough-for-the-check');
    auth.setSessionValidator(validator);
    const token = await auth.generateToken({ id: '1', email: 'a@example.com', roles: ['admin'], jti: 'session-1' } as never);
    const res = { status: vi.fn(), json: vi.fn(), clearCookie: vi.fn() };
    res.status.mockReturnValue(res);
    const next = vi.fn();
    await auth.middleware()({ url: '/x', method: 'GET', headers: { authorization: `Bearer ${token}` }, cookies: {}, get: () => undefined, hostname: 'localhost' } as never, res as never, next);
    return { res, next };
  };

  it('is asked to come back, and keeps its cookie', async () => {
    const { res, next } = await answer(async () => { throw new SessionCheckUnavailableError(); });
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.clearCookie).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  it('is still signed out when the session has ended', async () => {
    const { res, next } = await answer(async () => false);
    expect(res.clearCookie).toHaveBeenCalled();
    expect(next).toHaveBeenCalled();
  });
});
