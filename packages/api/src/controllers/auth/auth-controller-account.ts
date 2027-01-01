import { AuthErrorCode } from '@api/controllers/auth/enums/auth-error-code.enum';
import { Response } from 'express';
import { LinkOnlyAccount, NetworkAddressUtils, SystemConstants } from '@fromcode119/core';
import { AuthControllerAppSession } from '@api/controllers/auth/auth-controller-app-session';
import { CoercionUtils } from '@fromcode119/core';
import { PersonalDataErasureService } from '@fromcode119/core';
import { ReadOnlyOverrideGrantUtils } from '@api/utils/read-only-override-grant-utils';
import { SecurityNotificationEvent } from '@api/controllers/auth/enums/security-notification-event.enum';
import { SsoIdentity } from '@api/controllers/auth/sso/sso-identity';

export class AuthControllerAccount extends AuthControllerAppSession {
  async verifyPassword(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const refused = await this.confirmPresence(req, user);
    if (refused) return res.status(400).json({ error: refused });

    return res.json({ success: true, ...(await this.mintRequestedGrant(req, userId)) });
  }

  /**
   * Proves the signed-in person is the one at the keyboard: by their password, or — for an account
   * that signs in through Apple or Google and so has a password it never saw — by a fresh sign-in token
   * from an enabled provider that names the SAME verified email. Returns the refusal to send, or null.
   *
   * Without the token path such an account could not delete itself or pass any password check at all,
   * and both stores require that an app which creates accounts lets its users delete them.
   */
  protected async confirmPresence(req: any, user: any): Promise<string | null> {
    const password = CoercionUtils.toString(req.body?.password);
    if (password) {
      const matches = await this.auth.comparePassword(password, String(user.password || ''));
      return matches ? null : 'Current password is invalid';
    }
    const provider = CoercionUtils.toKey(req.body?.provider);
    const idToken = CoercionUtils.toString(req.body?.idToken);
    if (!provider || !idToken) return 'Password is required';
    if (!(await this.getConfiguredSsoProviders()).includes(provider)) return 'This sign-in provider is not enabled';

    let identity: SsoIdentity;
    try {
      identity = SsoIdentity.from(await this.manager.hooks.call('auth:sso:resolve-user', {
        provider, idToken, accessToken: '', profile: null,
        ip: NetworkAddressUtils.resolveClientIp(req), userAgent: req.headers?.['user-agent'],
      }));
    } catch (err: any) {
      return err?.message || 'The sign-in could not be confirmed';
    }
    const sameAccount = identity.emailVerified && !!identity.email && identity.email === this.normalizeEmail(user.email);
    return sameAccount ? null : 'This sign-in belongs to a different account';
  }

  /**
   * Turns a successful re-authentication into a short-lived, scoped GRANT, so the caller never has to
   * keep the password to prove it later.
   *
   * This endpoint used to answer a bare `{ success: true }` and ignore the `purpose`/`collectionSlug`/
   * `recordId` the admin already sent it — which is why the read-only override had to hold the account
   * password in browser memory and replay it in the record body on every save. A caller that asks for
   * no known purpose still gets the bare answer, so the plain "confirm it is you" use keeps working.
   */
  private async mintRequestedGrant(req: any, userId: string | number): Promise<Record<string, unknown>> {
    const purpose = CoercionUtils.toString(req.body?.purpose);
    if (purpose !== ReadOnlyOverrideGrantUtils.PURPOSE) return {};

    const collectionSlug = CoercionUtils.toString(req.body?.collectionSlug);
    if (!collectionSlug) return {};

    const grant = await this.auth.generateGrantToken({
      userId,
      purpose,
      scope: ReadOnlyOverrideGrantUtils.scope(collectionSlug, req.body?.recordId),
    });
    return { grant };
  }

  /**
   * GDPR data export — everything this site holds about the signed-in user (no password, no secrets).
   *
   * DELEGATES to `PersonalDataErasureService.exportAll`, the same walk a DSAR export runs, for the
   * same reason `deleteMyAccount` delegates to `eraseAll`: two doors to one right must not disagree.
   * This used to assemble an account and a person record by hand — two objects — while the identical
   * request through a DSAR returned sixteen datasets including the subject's orders, invoices, form
   * submissions and affiliate record. Someone exercising Art. 15 from their own account page was
   * told, in effect, that the platform held almost nothing about them.
   *
   * `account` stays as a named object on the response because clients read it; it is now taken from
   * the walk rather than assembled a second time.
   */
  async exportMyData(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const datasets = await new PersonalDataErasureService(this.db)
      .exportAll({ email: String(user.email ?? ''), userId });

    const account = {
      id: user.id, email: this.normalizeEmail(user.email), username: user.username ?? null,
      firstName: user.firstName ?? user.first_name ?? null, lastName: user.lastName ?? user.last_name ?? null,
      roles: this.readRoles(user), createdAt: user.createdAt ?? user.created_at ?? null,
    };

    return res.json({ exportedAt: new Date().toISOString(), account, datasets });
  }

  async changePassword(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const { currentPassword, newPassword, revokeOtherSessions } = req.body || {};
    const user = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!user) return res.status(404).json({ error: 'User not found' });
    // Someone who came in by a link has no current password to give: this is their first.
    const first = await LinkOnlyAccount.is(this.db, user);
    if (!newPassword || (!currentPassword && !first)) {
      return res.status(400).json({ error: 'Current password and new password are required' });
    }

    const currentMatches = first || await this.auth.comparePassword(String(currentPassword), String(user.password || ''));
    if (!currentMatches) {
      return res.status(400).json(AuthErrorCode.CURRENT_PASSWORD_INVALID.body('Current password is invalid'));
    }

    const passwordError = await this.validatePasswordAgainstPolicy(String(newPassword), {
      userId,
      email: this.normalizeEmail(user.email),
      currentPasswordHash: String(user.password || '')
    });
    if (passwordError) {
      return res.status(400).json(passwordError.body());
    }

    const hashed = await this.auth.hashPassword(String(newPassword));
    await this.db.update(SystemConstants.TABLE.USERS, { id: userId }, { password: hashed, updatedAt: new Date() });
    await this.pushPasswordHistory(userId, hashed);
    await this.upsertMeta(this.getPasswordChangedAtKey(userId), new Date().toISOString());
    await this.setForcePasswordReset(userId, false);

    if (revokeOtherSessions !== false) {
      await this.revokeOtherSessionsForUser(userId, String(req.user?.jti || ''));
      this.forgetCircleLink(req, res);
    }

    await this.manager.writeLog(
      'INFO',
      `Password changed for ${user.email}`,
      'system',
      { event: 'auth.password.changed', userId, email: user.email, ip: NetworkAddressUtils.resolveClientIp(req), revokeOtherSessions: revokeOtherSessions !== false }
    ).catch(() => {});

    await this.sendSecurityNotification({
      userId,
      to: this.normalizeEmail(user.email),
      event: SecurityNotificationEvent.PASSWORD_CHANGED,
    });

    return res.json({ success: true, message: 'Password changed successfully.' });
  }
}
