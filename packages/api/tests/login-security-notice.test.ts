import { describe, expect, it, vi } from 'vitest';
import { AuthManager } from '@fromcode119/auth';
import { SystemConstants } from '@fromcode119/core';
import { AuthControllerLifecycle } from '@api/controllers/auth/auth-controller-lifecycle';

/**
 * The "new login" email is about a sign-in from somewhere new. Signing in again from a device and an
 * address the account has already used sends nothing.
 */
describe('the new-login security email', () => {
  const EMAIL = 'shopper@example.test';
  const CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  const CHROME_UPDATED = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
  const FIREFOX = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:143.0) Gecko/20100101 Firefox/143.0';

  const signIn = async (history: Array<{ userAgent: string; ipAddress: string; createdAt?: string }>, userAgent: string, address: string, passwordChangedAt = '') => {
    const db = {
      findOne: vi.fn(async () => ({ id: 5, email: EMAIL, password: 'stored-hash' })),
      // The shape this connection really returns for a system table: column names, not camelCase.
      find: vi.fn(async (table: string) => (table === SystemConstants.TABLE.SESSIONS
        ? history.map(({ userAgent, ipAddress, createdAt }) => ({ user_agent: userAgent, ip_address: ipAddress, created_at: createdAt, is_revoked: true }))
        : [])),
      update: vi.fn(async () => ({})),
    } as any;
    const auth = new AuthManager('test-secret');
    vi.spyOn(auth, 'comparePassword').mockResolvedValue(true);
    vi.spyOn(auth, 'needsRehash').mockReturnValue(false);
    const controller: any = new AuthControllerLifecycle({ db, hooks: { call: vi.fn() }, writeLog: vi.fn(async () => {}) } as any, auth);
    controller.db = db;
    const sendSecurityNotification = vi.fn(async () => {});
    Object.assign(controller, {
      sendSecurityNotification,
      readMetaRow: vi.fn(async (key: string) => (passwordChangedAt && key.endsWith(':password_changed_at') ? { value: passwordChangedAt } : null)),
      deleteMeta: vi.fn(async () => {}),
      getLoginThrottleSettings: vi.fn(async () => ({ threshold: 5, windowMinutes: 15, lockoutMinutes: 30, captchaEnabled: false, captchaThreshold: 3, addressThreshold: 30, passwordResetLimit: 5 })),
      getUserAccountStatus: vi.fn(async () => null),
      requiresEmailVerification: vi.fn(async () => false),
      getForcePasswordReset: vi.fn(async () => false),
      issueLoginSession: vi.fn(async () => ({ token: 't', user: { jti: 'j' }, availableTenants: [] })),
    });
    const res: any = {};
    res.status = vi.fn(() => res);
    res.json = vi.fn(() => res);
    await controller.login({ body: { email: EMAIL, password: 'right' }, headers: { 'user-agent': userAgent }, socket: { remoteAddress: address }, ip: address }, res);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ token: 't' }));
    return sendSecurityNotification;
  };

  it('is sent for the first sign-in of an account', async () => {
    expect(await signIn([], CHROME, '203.0.113.7')).toHaveBeenCalledTimes(1);
  });

  it('is not sent again from the same device and address', async () => {
    expect(await signIn([{ userAgent: CHROME, ipAddress: '203.0.113.7' }], CHROME, '203.0.113.7')).not.toHaveBeenCalled();
  });

  it('treats an updated browser as the same device', async () => {
    expect(await signIn([{ userAgent: CHROME, ipAddress: '203.0.113.7' }], CHROME_UPDATED, '203.0.113.7')).not.toHaveBeenCalled();
  });

  it('is sent when the device and the address were only seen in different sign-ins', async () => {
    const history = [{ userAgent: CHROME, ipAddress: '198.51.100.4' }, { userAgent: FIREFOX, ipAddress: '203.0.113.7' }];
    expect(await signIn(history, CHROME, '203.0.113.7')).toHaveBeenCalledTimes(1);
  });

  it('never matches a missing device', async () => {
    expect(await signIn([{ userAgent: '', ipAddress: '203.0.113.7' }], '', '203.0.113.7')).toHaveBeenCalledTimes(1);
  });

  it('starts the history again after a password change', async () => {
    const history = [{ userAgent: CHROME, ipAddress: '203.0.113.7', createdAt: '2026-11-01T10:00:00.000Z' }];
    expect(await signIn(history, CHROME, '203.0.113.7', '2026-11-02T10:00:00.000Z')).toHaveBeenCalledTimes(1);
    expect(await signIn(history, CHROME, '203.0.113.7', '2026-10-30T10:00:00.000Z')).not.toHaveBeenCalled();
  });

  it('treats a rotated IPv6 address inside the same /64 as the same address', async () => {
    const history = [{ userAgent: CHROME, ipAddress: '2a01:4f8:1c19:96de::1' }];
    expect(await signIn(history, CHROME, '2a01:4f8:1c19:96de:a1b2:c3d4:e5f6:7788')).not.toHaveBeenCalled();
  });

  it('is sent for a new device', async () => {
    expect(await signIn([{ userAgent: CHROME, ipAddress: '203.0.113.7' }], FIREFOX, '203.0.113.7')).toHaveBeenCalledTimes(1);
  });

  it('is sent for a new address', async () => {
    expect(await signIn([{ userAgent: CHROME, ipAddress: '203.0.113.7' }], CHROME, '198.51.100.4')).toHaveBeenCalledTimes(1);
  });
});
