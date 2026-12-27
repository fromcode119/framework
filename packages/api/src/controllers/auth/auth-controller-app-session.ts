import { Response } from 'express';
import { StorefrontVisitorUser } from '@fromcode119/auth';
import { SystemConstants, TenantMembershipService, TenantMode } from '@fromcode119/core';
import { AuthControllerSession } from '@api/controllers/auth/auth-controller-session';
import { AccountStatus } from '@api/controllers/auth/enums/account-status.enum';

/**
 * An app keeping its person signed in while they use it.
 *
 * A session ends a fixed time after the sign-in, however much it is used: someone who opened an app every
 * day was asked to sign in again every week. The app asks here for the SAME session to last longer: the
 * same row and the same `jti`, so signing out, signing out everywhere, a new password, an operator ending it
 * and a deleted account all still end it. A session already over, or a sign-in no app made (a website's, the
 * console's), is never renewed.
 */
export class AuthControllerAppSession extends AuthControllerSession {
  async renewAppSession(req: any, res: Response) {
    const userId = this.parseUserId(req.user?.id);
    if (!userId || !req.user.jti) return res.status(401).json({ error: 'Unauthorized' });
    if (req.user.appSession !== true) return res.status(409).json({ error: 'not_an_app_session' });
    const account = await this.db.findOne(SystemConstants.TABLE.USERS, { id: userId });
    if (!account) return res.status(401).json({ error: 'Unauthorized' });
    if ((await this.getUserAccountStatus(userId)) === AccountStatus.SUSPENDED) return res.status(403).json({ error: 'account_suspended' });
    // An address still to be confirmed does not stop it: a guest who added one would lose their own records over a typo.
    if (await this.getForcePasswordReset(userId)) return res.status(403).json({ error: 'password_reset_required' });
    if (!(await this.stillOnSite(String(userId), req.user.tenantId))) return res.status(403).json({ error: 'not_on_site' });

    const minutes = await this.getAppSessionDurationMinutes();
    // Only a session nobody ended meanwhile: one revoked since the request was let in is not brought back.
    const renewed = await this.db.update(
      SystemConstants.TABLE.SESSIONS,
      { tokenId: req.user.jti, isRevoked: false },
      { expiresAt: new Date(Date.now() + minutes * 60_000), updatedAt: new Date() },
    );
    if (!renewed) return res.status(401).json({ error: 'Unauthorized' });

    const token = await this.auth.generateToken(await this.renewedIdentity(req.user, account), {
      expiresIn: `${minutes}m`,
      tenantId: req.user.tenantId,
    });
    return res.json({ token });
  }

  /** Whether the person may still sign in to the site this session is on. */
  private async stillOnSite(userId: string, tenantId?: string): Promise<boolean> {
    if (!TenantMode.isEnabled() || !tenantId) return true;
    return (await new TenantMembershipService(this.db).hasAccess(userId, tenantId)) || this.onlyOnTeamOfSoldWorkspace(tenantId, userId);
  }

  /**
   * What the renewed token says: the account as it is now (its address may be newer than the sign-in), and never
   * more than the session had, nor what the account has lost since. An app's person is a customer (the request gate
   * sees to it), so nothing of the console's goes on with the session.
   */
  private async renewedIdentity(session: any, account: any): Promise<any> {
    const { exp: _exp, iat: _iat, nbf: _nbf, tenantId, ...identity } = session;
    const now = await this.scopeSessionToTenant(String(account.id), tenantId, {
      roles: await this.resolveEffectiveRoles(account),
      permissions: await this.auth.getUserPermissions(Number(account.id)),
    });
    const kept = (had: string[] | undefined, has: string[]) => (had ?? []).filter((one) => has.includes(one));
    return StorefrontVisitorUser.inApp({
      ...identity,
      email: this.normalizeEmail(account.email),
      firstName: this.readUserFirstName(account),
      lastName: this.readUserLastName(account),
      anonymous: await this.isAnonymousAccount(Number(account.id)),
      roles: kept(identity.roles, now.roles),
      permissions: kept(identity.permissions, now.permissions),
    });
  }
}
